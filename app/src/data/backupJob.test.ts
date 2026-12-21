import { afterEach, describe, expect, it } from "vitest";
import { backupJob, expireReadyBackup, resetBackupJob, saveReadyBackup, startBackup } from "./backupJob";
import type { BackupFile } from "../domain/backup";

const file: BackupFile = { name: "fms-backup-2026-01-02.json", body: "{}", said: "Backed up." };

afterEach(() => resetBackupJob());

describe("backupJob", () => {
  it("keeps a ready backup outside any screen until it is saved", async () => {
    await startBackup(async () => ({ kind: "ready", file }), "m", () => 5);
    expect(backupJob()).toMatchObject({ phase: "ready", madeAt: 5, mark: "m" });
    const saved: string[] = [];
    saveReadyBackup((f) => { saved.push(f.name); }, () => 9);
    expect(saved).toEqual([file.name]);
    expect(backupJob()).toEqual({ phase: "saved", at: 9, name: file.name });
  });

  it("ignores a second press while the first is still preparing", async () => {
    let runs = 0;
    let finish: () => void = () => {};
    const first = startBackup(() => new Promise((r) => { runs += 1; finish = () => r({ kind: "saved", name: "x" }); }), "m");
    await startBackup(async () => { runs += 1; return { kind: "saved" }; }, "m");
    expect(runs).toBe(1);
    finish();
    await first;
    expect(backupJob().phase).toBe("saved");
  });

  it("lets a stale one go, saying why, and never saves it", async () => {
    await startBackup(async () => ({ kind: "ready", file }), "m", () => 5);
    expireReadyBackup("changed");
    expect(backupJob()).toEqual({ phase: "expired", madeAt: 5, why: "changed" });
    const saved: string[] = [];
    saveReadyBackup((f) => { saved.push(f.name); });
    expect(saved).toEqual([]);
  });

  it("stays ready while the browser holds the file for one more tap", async () => {
    await startBackup(async () => ({ kind: "ready", file }), "m", () => 5);
    saveReadyBackup(() => "waiting", () => 9);
    expect(backupJob()).toMatchObject({ phase: "ready", madeAt: 5 });
    saveReadyBackup(() => "saved", () => 11);
    expect(backupJob()).toEqual({ phase: "saved", at: 11, name: file.name });
  });

  it("says a failure, thrown or returned", async () => {
    await startBackup(async () => { throw new Error("offline"); }, "m");
    expect(backupJob()).toMatchObject({ phase: "failed" });
    expect((backupJob() as { message: string }).message).toContain("offline");
  });
});
