import { describe, it, expect, vi, beforeEach } from "vitest";
import * as vscode from "vscode";
import { checkEnvironmentCommand } from "../checkEnvironment";
import { checkEnvironment, type EnvironmentReport } from "../../services/environmentService";

vi.mock("vscode");
vi.mock("../../services/environmentService");

const passed: EnvironmentReport = {
    allPassed: true,
    results: [
        { name: "Node.js", status: "installed", version: "v22.0.0" },
        { name: "Git", status: "installed", version: "2.45.0" },
    ],
};

const gitMisconfigured: EnvironmentReport = {
    allPassed: false,
    results: [
        { name: "Node.js", status: "installed", version: "v22.0.0" },
        { name: "Git", status: "misconfigured", version: "2.45.0", detail: "Git 已安裝，但尚未設定 user.name" },
    ],
};

const dotnetMissing: EnvironmentReport = {
    allPassed: false,
    results: [
        { name: ".NET SDK 10.0", status: "missing", downloadUrl: "https://dotnet.microsoft.com/download/dotnet/10.0" },
    ],
};

describe("checkEnvironmentCommand", () => {
    beforeEach(() => {
        vi.resetAllMocks();
        vi.mocked(vscode.window.withProgress).mockImplementation(
            async (_options, task) => task({ report: vi.fn() }, undefined as never)
        );
    });

    it("should stay silent on startup when everything passed", async () => {
        vi.mocked(checkEnvironment).mockResolvedValue(passed);
        const onReport = vi.fn();

        await checkEnvironmentCommand({ silentIfPassed: true, onReport });

        expect(checkEnvironment).toHaveBeenCalledTimes(1);
        expect(onReport).toHaveBeenCalledWith(passed);
        expect(vscode.window.withProgress).not.toHaveBeenCalled();
        expect(vscode.window.showInformationMessage).not.toHaveBeenCalled();
        expect(vscode.window.showWarningMessage).not.toHaveBeenCalled();
    });

    it("should show the result when run manually and everything passed", async () => {
        vi.mocked(checkEnvironment).mockResolvedValue(passed);

        await checkEnvironmentCommand();

        expect(checkEnvironment).toHaveBeenCalledTimes(1);
        expect(vscode.window.showInformationMessage).toHaveBeenCalledTimes(1);
    });

    it("should warn when Git is only misconfigured (no download link)", async () => {
        vi.mocked(checkEnvironment).mockResolvedValue(gitMisconfigured);

        await checkEnvironmentCommand();

        const call = vi.mocked(vscode.window.showWarningMessage).mock.calls[0] as unknown[];
        expect(call[0]).toContain("1 個問題");
        expect(call[0]).toContain("Git");
        expect(call.slice(1)).toEqual(["查看詳情"]);
    });

    it("should warn on startup too, and offer to stop reminding", async () => {
        vi.mocked(checkEnvironment).mockResolvedValue(gitMisconfigured);

        await checkEnvironmentCommand({ silentIfPassed: true });

        const call = vi.mocked(vscode.window.showWarningMessage).mock.calls[0] as unknown[];
        expect(call.slice(1)).toEqual(["查看詳情", "不再提醒"]);
    });

    it("should open download pages for missing tools", async () => {
        vi.mocked(checkEnvironment).mockResolvedValue(dotnetMissing);
        vi.mocked(vscode.window.showWarningMessage).mockResolvedValue("開啟下載頁面" as never);

        await checkEnvironmentCommand();

        const call = vi.mocked(vscode.window.showWarningMessage).mock.calls[0] as unknown[];
        expect(call.slice(1)).toEqual(["查看詳情", "開啟下載頁面"]);
        expect(vscode.env.openExternal).toHaveBeenCalledTimes(1);
    });
});
