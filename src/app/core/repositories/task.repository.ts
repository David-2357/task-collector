import { inject, Injectable } from '@angular/core';
import { SQLiteDBConnection } from '@capacitor-community/sqlite';
import { DatabaseService } from '@core/services/database.service';
import { TaskActive, TaskDefinition, TaskFrequency, TaskWriteInput } from '@core/models/task.model';
import { Category } from '@core/models/category.model';
import {
  DAY_MS,
  daysBetween,
  getStartOfToday,
  getStartOfDayMs,
  getNextWeekdayMs,
  parseDueDateToEndOfDay,
} from '@core/utils/date.util';
import { SOFT_DELETE_SET, sqlNotDeleted } from '@core/utils/soft-delete.util';

interface TaskUpdateSnapshot {
  oldTask: any | undefined;
  oldActive: any | undefined;
  oldWeekdays: number[];
}

@Injectable({
  providedIn: 'root',
})
export class TaskRepository {
  private databaseService = inject(DatabaseService);

  /**
   * Inserta una nueva definición de tarea en `task`, sus días en `weekly_recurrence` (si aplica)
   * y su primera instancia programada en `task_active`.
   */
  async createTask(task: TaskWriteInput): Promise<void> {
    const todayStart = getStartOfToday();
    const { start: firstStart, end: firstEnd } = this.computeInitialTaskWindow(task, todayStart);
    const anchorDate = task.frequency === TaskFrequency.Monthly ? firstEnd : null;
    const categoryId = task.category?.id ?? null;

    return await this.databaseService.withConn(async (conn) => {
      const insertResult = await conn.run(
        `
        INSERT INTO task (name, frequency, interval, effort, category_id, anchor_date)
        VALUES (?, ?, ?, ?, ?, ?)
      `,
        [task.name, task.frequency, task.interval, task.effort, categoryId, anchorDate],
      );

      const newTaskId = insertResult?.changes?.lastId;
      if (!newTaskId) return;

      if (task.frequency === TaskFrequency.Weekly && task.weekdays?.length) {
        await this.insertWeeklyRecurrence(conn, newTaskId, task.weekdays);
      }

      await conn.run(`INSERT INTO task_active (task_id, start_date, end_date) VALUES (?, ?, ?)`, [
        newTaskId,
        firstStart,
        firstEnd,
      ]);
    });
  }

  /**
   * Actualiza la definición global de una tarea y sincroniza su recurrencia semanal
   * y ventana activa (`task_active`).
   *
   * Flujo de actualización:
   * 1. Carga el estado previo (`fetchTaskUpdateSnapshot`).
   * 2. Detecta si cambió la configuración de recurrencia (`hasRecurrenceChanged`)
   *    y resuelve el nuevo `anchor_date` (`resolveUpdatedAnchorDate`).
   * 3. Persiste los cambios en `task` y reemplaza `weekly_recurrence`.
   * 4. Ajusta `start_date`/`end_date` en `task_active` si corresponde (`syncActiveTaskWindowAfterUpdate`).
   */
  async updateTask(taskId: number, activeTaskId: number, task: TaskWriteInput): Promise<void> {
    const parsedEnd = parseDueDateToEndOfDay(task.dueDate);
    const todayStart = getStartOfToday();

    return await this.databaseService.withConn(async (conn) => {
      const { oldTask, oldActive, oldWeekdays } = await this.fetchTaskUpdateSnapshot(
        conn,
        taskId,
        activeTaskId,
      );

      const recurrenceChanged = this.hasRecurrenceChanged(oldTask, oldWeekdays, task);
      const newAnchorDate = this.resolveUpdatedAnchorDate(
        task,
        oldTask,
        recurrenceChanged,
        parsedEnd,
        todayStart,
      );
      const categoryId = task.category?.id ?? null;

      await conn.run(
        `UPDATE task SET name = ?, frequency = ?, interval = ?, effort = ?, category_id = ?, anchor_date = ? WHERE id = ?`,
        [task.name, task.frequency, task.interval, task.effort, categoryId, newAnchorDate, taskId],
      );

      await conn.run(`DELETE FROM weekly_recurrence WHERE task_id = ?`, [taskId]);

      if (task.frequency === TaskFrequency.Weekly && task.weekdays?.length) {
        await this.insertWeeklyRecurrence(conn, taskId, task.weekdays);
      }

      await this.syncActiveTaskWindowAfterUpdate(
        conn,
        activeTaskId,
        task,
        oldActive,
        recurrenceChanged,
        parsedEnd,
        todayStart,
      );
    });
  }

  /**
   * Actualiza solo una instancia específica de la tarea (fecha límite).
   * Se actualizan tanto `start_date` como `end_date` para mantener la ventana coherente:
   * `start_date` = inicio del día, `end_date` = fin del día (23:59:59.999), igual que en `createTask`.
   */
  async updateTaskInstance(activeTaskId: number, dueDate?: string): Promise<void> {
    const end = parseDueDateToEndOfDay(dueDate);
    if (end === null) return;

    return await this.databaseService.withConn(async (conn) => {
      const start = getStartOfDayMs(end);
      await conn.run(`UPDATE task_active SET start_date = ?, end_date = ? WHERE id = ?`, [
        start,
        end,
        activeTaskId,
      ]);
    });
  }

  /**
   * Elimina lógicamente la plantilla global de tarea y elimina físicamente sus instancias activas.
   *
   * Convención:
   *  - Las filas de `task` usan borrado lógico (deleted = 1) para que el historial y las
   *    referencias de claves foráneas se mantengan intactas.
   *  - Las filas de `task_active` se eliminan físicamente porque son registros de
   *    programación transitorios sin valor de auditoría a largo plazo.
   */
  async deleteGlobalTask(taskId: number): Promise<void> {
    return await this.databaseService.withConn(async (conn) => {
      await conn.run(`UPDATE task SET ${SOFT_DELETE_SET} WHERE id = ?`, [taskId]);
      await conn.run(`DELETE FROM task_active WHERE task_id = ?`, [taskId]);
    });
  }

  /**
   * Obtiene todas las tareas activas (`task_active`) no eliminadas, unidas con su categoría
   * y días de recurrencia semanal, ordenadas por `end_date`.
   */
  async getActiveTasks(): Promise<TaskActive[]> {
    return await this.databaseService.withConn(async (conn) => {
      const res = await conn.query(
        `
        SELECT ta.id, t.id as task_id, t.name, t.frequency, t.interval, t.effort,
               ta.start_date, ta.end_date,
               c.id as category_id, c.name as category_name, c.image_name as category_image_name,
               GROUP_CONCAT(wr.weekday) as weekdays
        FROM task_active ta
        JOIN task t ON ta.task_id = t.id
        JOIN category c ON t.category_id = c.id
        LEFT JOIN weekly_recurrence wr ON t.id = wr.task_id
        WHERE ${sqlNotDeleted('t')}
        GROUP BY ta.id
        ORDER BY ta.end_date
      `,
        [],
      );

      return (res.values || []).map((row: any) => this.formatDBRowToTaskActive(row));
    });
  }

  // =========================================================================
  // MÉTODOS SOLICITADOS POR EL TASK RECURRENCE SERVICE Y ACTION SERVICE
  // =========================================================================

  async getLastCronRunDate(): Promise<string | null> {
    return await this.databaseService.withConn(async (conn) => {
      const res = await conn.query(`SELECT last_cron_run FROM player_state LIMIT 1`, []);
      return res.values?.[0]?.last_cron_run ? String(res.values[0].last_cron_run) : null;
    });
  }

  async updateLastCronRunDate(dateStr: string): Promise<void> {
    return await this.databaseService.withConn(async (conn) => {
      await conn.run(`UPDATE player_state SET last_cron_run = ?`, [dateStr]);
    });
  }

  async getGlobalRecurringTasks(): Promise<TaskDefinition[]> {
    return await this.databaseService.withConn(async (conn) => {
      const res = await conn.query(
        `SELECT id, frequency, interval, anchor_date FROM task WHERE frequency != 0 AND ${sqlNotDeleted()}`,
        [],
      );

      return (res.values ?? []).map((row: any) => this.mapRowToTaskDefinition(row));
    });
  }

  async getActiveTasksTodaySet(
    taskIds: number[],
    start: number,
    end: number,
  ): Promise<Set<number>> {
    if (!taskIds || taskIds.length === 0) return new Set<number>();

    return await this.databaseService.withConn(async (conn) => {
      const placeholders = this.buildInPlaceholders(taskIds.length);

      // Comprobación de solapamiento: si empezó antes del fin de hoy y termina después del inicio
      // de hoy, la instancia sigue activa en pantalla y no debe duplicarse.
      const res = await conn.query(
        `SELECT DISTINCT task_id
         FROM task_active
         WHERE task_id IN (${placeholders})
           AND start_date <= ? AND end_date >= ?`,
        [...taskIds, end, start],
      );

      return new Set((res.values ?? []).map((r: any) => Number(r.task_id)));
    });
  }

  async getSkippedTasksTodaySet(
    taskIds: number[],
    start: number,
    end: number,
  ): Promise<Set<number>> {
    if (!taskIds || taskIds.length === 0) return new Set<number>();

    return await this.databaseService.withConn(async (conn) => {
      const placeholders = this.buildInPlaceholders(taskIds.length);

      const res = await conn.query(
        `SELECT DISTINCT task_id
         FROM task_skips
         WHERE task_id IN (${placeholders})
           AND start_date >= ? AND start_date <= ?`,
        [...taskIds, start, end],
      );

      return new Set((res.values ?? []).map((r: any) => Number(r.task_id)));
    });
  }

  async getTaskDefinition(taskId: number): Promise<TaskDefinition | null> {
    return await this.databaseService.withConn(async (conn) => {
      const res = await conn.query(
        `SELECT id, frequency, interval, anchor_date FROM task WHERE id = ?`,
        [taskId],
      );
      const row = res.values?.[0];
      return row ? this.mapRowToTaskDefinition(row) : null;
    });
  }

  async getLastCompletedDueDate(taskId: number): Promise<number | null> {
    return await this.databaseService.withConn(async (conn) => {
      const res = await conn.query(
        `SELECT MAX(end_date) as last_due FROM task_history WHERE task_id = ?`,
        [taskId],
      );
      return res.values?.[0]?.last_due ? Number(res.values[0].last_due) : null;
    });
  }

  async getTaskWeekdays(taskId: number): Promise<number[]> {
    return await this.databaseService.withConn(async (conn) => {
      const res = await conn.query(`SELECT weekday FROM weekly_recurrence WHERE task_id = ?`, [
        taskId,
      ]);
      return (res.values ?? []).map((r: any) => Number(r.weekday));
    });
  }

  async getActiveTaskDatesSet(
    taskId: number,
    startMs: number,
    endMs: number,
  ): Promise<Set<number>> {
    return await this.databaseService.withConn(async (conn) => {
      const res = await conn.query(
        `SELECT start_date FROM task_active WHERE task_id = ? AND start_date >= ? AND start_date <= ?`,
        [taskId, startMs, endMs],
      );
      return new Set((res.values ?? []).map((r: any) => Number(r.start_date)));
    });
  }

  async getSkippedTaskDatesSet(
    taskId: number,
    startMs: number,
    endMs: number,
  ): Promise<Set<number>> {
    return await this.databaseService.withConn(async (conn) => {
      const res = await conn.query(
        `SELECT start_date FROM task_skips WHERE task_id = ? AND start_date >= ? AND start_date <= ?`,
        [taskId, startMs, endMs],
      );
      return new Set((res.values ?? []).map((r: any) => Number(r.start_date)));
    });
  }

  async insertActiveTaskSingle(taskId: number, start: number, end: number): Promise<void> {
    return await this.databaseService.withConn(async (conn) => {
      await conn.run(`INSERT INTO task_active (task_id, start_date, end_date) VALUES (?, ?, ?)`, [
        taskId,
        start,
        end,
      ]);
    });
  }

  async skipTaskActiveById(
    taskActiveId: number,
    skippedAt: number,
    reason = 'user_deleted',
  ): Promise<{ taskId: number; startDate: number }> {
    return await this.databaseService.withConn(async (conn) => {
      const row = await this.queryActiveTaskDatesOrThrow(conn, taskActiveId);

      const set = [
        {
          statement: `INSERT INTO task_skips (task_id, start_date, end_date, skipped_at, reason) VALUES (?, ?, ?, ?, ?)`,
          values: [row.taskId, row.startDate, row.endDate, skippedAt, reason],
        },
        {
          statement: `DELETE FROM task_active WHERE id = ?`,
          values: [taskActiveId],
        },
      ];

      await conn.executeSet(set, true);
      return { taskId: row.taskId, startDate: row.startDate };
    });
  }

  async getWeeklyRecurrenceMap(taskIds: number[]): Promise<Map<number, number[]>> {
    const map = new Map<number, number[]>();
    if (!taskIds || taskIds.length === 0) return map;

    return await this.databaseService.withConn(async (conn) => {
      const placeholders = this.buildInPlaceholders(taskIds.length);
      const res = await conn.query(
        `SELECT task_id, weekday FROM weekly_recurrence WHERE task_id IN (${placeholders})`,
        taskIds,
      );

      for (const r of res.values ?? []) {
        const taskId = Number((r as any).task_id);
        const weekday = Number((r as any).weekday);
        const arr = map.get(taskId) ?? [];
        arr.push(weekday);
        map.set(taskId, arr);
      }
      return map;
    });
  }

  async getLastCompletionsDueDateMap(taskIds: number[]): Promise<Map<number, number>> {
    const map = new Map<number, number>();
    if (!taskIds || taskIds.length === 0) return map;

    return await this.databaseService.withConn(async (conn) => {
      const placeholders = this.buildInPlaceholders(taskIds.length);
      const res = await conn.query(
        `SELECT task_id, MAX(end_date) AS last_due_date
         FROM task_history
         WHERE task_id IN (${placeholders})
         GROUP BY task_id`,
        taskIds,
      );

      for (const r of res.values ?? []) {
        map.set(Number((r as any).task_id), Number((r as any).last_due_date));
      }
      return map;
    });
  }

  async insertActiveTasksBatch(taskIds: number[], start: number, end: number): Promise<void> {
    if (!taskIds || taskIds.length === 0) return;

    return await this.databaseService.withConn(async (conn) => {
      const placeholders = taskIds.map(() => '(?, ?, ?)').join(',');
      const params: number[] = [];

      for (const id of taskIds) {
        params.push(id, start, end);
      }

      await conn.run(
        `INSERT INTO task_active (task_id, start_date, end_date) VALUES ${placeholders}`,
        params,
      );
    });
  }

  async postponeTaskActiveById(taskActiveId: number, ms: number): Promise<void> {
    return await this.databaseService.withConn(async (conn) => {
      await conn.run(`UPDATE task_active SET end_date = end_date + ? WHERE id = ?`, [
        ms,
        taskActiveId,
      ]);
    });
  }

  async setTaskActiveDatesById(taskActiveId: number, _start: number, end: number): Promise<void> {
    return await this.databaseService.withConn(async (conn) => {
      // Ignoramos el 'start' que llega para proteger el ancla del ciclo
      await conn.run(`UPDATE task_active SET end_date = ? WHERE id = ?`, [end, taskActiveId]);
    });
  }

  async deleteTaskActiveById(taskActiveId: number): Promise<void> {
    return await this.databaseService.withConn(async (conn) => {
      await conn.run(`DELETE FROM task_active WHERE id = ?`, [taskActiveId]);
    });
  }

  async completeTaskActiveById(
    taskActiveId: number,
    completedAt: number,
  ): Promise<{ taskId: number; startDate: number; endDate: number }> {
    return await this.databaseService.withConn(async (conn) => {
      const row = await this.queryActiveTaskDatesOrThrow(conn, taskActiveId);

      // El retraso se calcula contra la fecha límite actual (si se pospuso, no cuenta como retraso)
      const daysLate = Math.max(0, daysBetween(row.endDate, completedAt));

      // Reconstruimos el end_date original del ciclo a partir del ancla startDate (00:00:00)
      const originalCycleEndDate = row.startDate + DAY_MS - 1;

      const set = [
        {
          statement: `INSERT INTO task_history (task_id, completed_at, end_date, days_late) VALUES (?, ?, ?, ?)`,
          values: [row.taskId, completedAt, originalCycleEndDate, daysLate],
        },
        {
          statement: `DELETE FROM task_active WHERE id = ?`,
          values: [taskActiveId],
        },
      ];

      await conn.executeSet(set, true);
      return { taskId: row.taskId, startDate: row.startDate, endDate: originalCycleEndDate };
    });
  }

  // =========================================================================
  // HELPERS PRIVADOS DE CONSULTA, TRANSFORMACIÓN Y MAPEO
  // =========================================================================

  private formatDBRowToTaskActive(row: any): TaskActive {
    const category: Category = {
      id: Number(row.category_id),
      name: row.category_name,
      imageName: row.category_image_name,
    };

    return {
      taskActiveId: Number(row.id),
      id: Number(row.task_id),
      name: row.name,
      frequency: Number(row.frequency),
      interval: Number(row.interval),
      effort: Number(row.effort),
      category,
      startDate: Number(row.start_date),
      endDate: Number(row.end_date),
      weekdays: row.weekdays ? String(row.weekdays).split(',').map(Number) : undefined,
    };
  }

  private mapRowToTaskDefinition(row: any): TaskDefinition {
    return {
      id: Number(row.id),
      frequency: Number(row.frequency),
      interval: Number(row.interval),
      anchorDate: row.anchor_date ? Number(row.anchor_date) : undefined,
    };
  }

  private computeInitialTaskWindow(
    task: TaskWriteInput,
    todayStart: number,
  ): { start: number; end: number } {
    if (task.frequency === TaskFrequency.Weekly && task.weekdays?.length) {
      const start = getNextWeekdayMs(task.weekdays, todayStart);
      return { start, end: start + DAY_MS - 1 };
    }

    const end = parseDueDateToEndOfDay(task.dueDate) ?? todayStart + DAY_MS - 1;
    return { start: getStartOfDayMs(end), end };
  }

  private async insertWeeklyRecurrence(
    conn: SQLiteDBConnection,
    taskId: number,
    weekdays: number[],
  ): Promise<void> {
    for (const weekday of weekdays) {
      await conn.run(`INSERT INTO weekly_recurrence (task_id, weekday) VALUES (?, ?)`, [
        taskId,
        weekday,
      ]);
    }
  }

  private async fetchTaskUpdateSnapshot(
    conn: SQLiteDBConnection,
    taskId: number,
    activeTaskId: number,
  ): Promise<TaskUpdateSnapshot> {
    const oldTaskRes = await conn.query(
      `SELECT frequency, interval, anchor_date FROM task WHERE id = ?`,
      [taskId],
    );
    const oldActiveRes = await conn.query(
      `SELECT start_date, end_date FROM task_active WHERE id = ?`,
      [activeTaskId],
    );

    const oldTask = oldTaskRes.values?.[0];
    const oldActive = oldActiveRes.values?.[0];

    let oldWeekdays: number[] = [];
    if (oldTask && Number(oldTask.frequency) === TaskFrequency.Weekly) {
      const rw = await conn.query(`SELECT weekday FROM weekly_recurrence WHERE task_id = ?`, [
        taskId,
      ]);
      oldWeekdays = rw.values?.map((r: any) => Number(r.weekday)) ?? [];
    }

    return { oldTask, oldActive, oldWeekdays };
  }

  private hasRecurrenceChanged(oldTask: any, oldWeekdays: number[], task: TaskWriteInput): boolean {
    if (!oldTask) return true;
    if (Number(oldTask.frequency) !== task.frequency) return true;
    if (Number(oldTask.interval) !== task.interval) return true;

    const sortedOld = [...oldWeekdays].sort((a, b) => a - b);
    const sortedNew = [...(task.weekdays ?? [])].sort((a, b) => a - b);
    return (
      sortedOld.length !== sortedNew.length || sortedOld.some((day, idx) => day !== sortedNew[idx])
    );
  }

  private resolveUpdatedAnchorDate(
    task: TaskWriteInput,
    oldTask: any,
    recurrenceChanged: boolean,
    parsedEnd: number | null,
    todayStart: number,
  ): number | null {
    if (task.frequency !== TaskFrequency.Monthly) return null;
    if (!recurrenceChanged && oldTask?.anchor_date && !parsedEnd) {
      return Number(oldTask.anchor_date);
    }
    return parsedEnd ?? todayStart + DAY_MS - 1;
  }

  private async syncActiveTaskWindowAfterUpdate(
    conn: SQLiteDBConnection,
    activeTaskId: number,
    task: TaskWriteInput,
    oldActive: any,
    recurrenceChanged: boolean,
    parsedEnd: number | null,
    todayStart: number,
  ): Promise<void> {
    if (task.frequency === TaskFrequency.Weekly && task.weekdays?.length) {
      const currentIsFuture = oldActive && Number(oldActive.start_date) >= todayStart;
      if (!recurrenceChanged && currentIsFuture) return;

      const newStart = getNextWeekdayMs(task.weekdays, todayStart);
      const newEnd = newStart + DAY_MS - 1;
      await conn.run(`UPDATE task_active SET start_date = ?, end_date = ? WHERE id = ?`, [
        newStart,
        newEnd,
        activeTaskId,
      ]);
      return;
    }

    if (parsedEnd !== null) {
      const newStart = getStartOfDayMs(parsedEnd);
      await conn.run(`UPDATE task_active SET start_date = ?, end_date = ? WHERE id = ?`, [
        newStart,
        parsedEnd,
        activeTaskId,
      ]);
    }
  }

  private async queryActiveTaskDatesOrThrow(
    conn: SQLiteDBConnection,
    taskActiveId: number,
  ): Promise<{ taskId: number; startDate: number; endDate: number }> {
    const res = await conn.query(
      `SELECT task_id, start_date, end_date FROM task_active WHERE id = ?`,
      [taskActiveId],
    );
    const row = res.values?.[0];
    if (!row) {
      throw new Error(`task_active with id ${taskActiveId} not found`);
    }

    return {
      taskId: Number(row.task_id),
      startDate: Number(row.start_date),
      endDate: Number(row.end_date),
    };
  }

  private buildInPlaceholders(count: number): string {
    return Array(count).fill('?').join(',');
  }
}
