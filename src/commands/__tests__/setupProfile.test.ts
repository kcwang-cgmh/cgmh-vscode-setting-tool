import { describe, it, expect, vi, beforeEach } from "vitest";
import * as vscode from "vscode";
import { setupProfileCommand } from "../setupProfile";
import { defaultSettings } from "../../data/defaultSettings";

vi.mock("vscode");

function createMockGlobalState(store: Record<string, unknown> = {}): vscode.Memento {
    return {
        get: vi.fn((key: string, defaultValue?: unknown) => store[key] ?? defaultValue),
        update: vi.fn(async (key: string, value: unknown) => { store[key] = value; }),
        keys: vi.fn(() => Object.keys(store)),
    } as unknown as vscode.Memento;
}

function mockConfig(update: (key: string) => Promise<void>) {
    vi.mocked(vscode.workspace.getConfiguration).mockReturnValue({
        get: vi.fn(),
        inspect: vi.fn().mockReturnValue({ globalValue: undefined }),
        update: vi.fn(update),
    } as unknown as ReturnType<typeof vscode.workspace.getConfiguration>);
}

describe("setupProfileCommand", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(vscode.window.withProgress).mockImplementation(
            async (_options, task) => task({ report: vi.fn() }, undefined as never)
        );
    });

    it("should only guide the user when creating a new profile, without applying settings", async () => {
        const update = vi.fn(async () => { });
        mockConfig(update);
        vi.mocked(vscode.window.showQuickPick).mockResolvedValue({ label: "", value: "create" } as never);

        const globalState = createMockGlobalState();
        await setupProfileCommand(globalState);

        expect(vscode.commands.executeCommand).toHaveBeenCalledWith("workbench.profiles.actions.createProfile");
        expect(vscode.window.showInformationMessage).toHaveBeenCalledTimes(1);
        expect(update).not.toHaveBeenCalled();
        expect(globalState.update).not.toHaveBeenCalled();
    });

    it("should apply only the settings picked in the preview", async () => {
        const written: string[] = [];
        mockConfig(async (key) => { written.push(key); });
        const pickedKey = Object.keys(defaultSettings)[0];
        vi.mocked(vscode.window.showQuickPick).mockResolvedValue([{ label: pickedKey, key: pickedKey }] as never);

        await setupProfileCommand(createMockGlobalState(), { applyToCurrent: true });

        expect(written).toEqual([pickedKey]);
    });

    it("should warn with the failed keys when some settings cannot be applied", async () => {
        const failingKey = Object.keys(defaultSettings)[0];
        mockConfig(async (key) => {
            if (key === failingKey) { throw new Error("not registered"); }
        });
        vi.mocked(vscode.window.showQuickPick).mockResolvedValue(
            Object.keys(defaultSettings).map((key) => ({ label: key, key })) as never
        );

        await setupProfileCommand(createMockGlobalState(), { applyToCurrent: true });

        expect(vscode.window.showWarningMessage).toHaveBeenCalledTimes(1);
        expect(vi.mocked(vscode.window.showWarningMessage).mock.calls[0][0]).toContain(failingKey);
    });
});
