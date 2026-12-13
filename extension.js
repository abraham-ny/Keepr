const vscode = require('vscode');

const ACCEPT_FILE_COMMAND = 'chatEditing.acceptFile';
const ACCEPT_ALL_COMMAND = 'chatEditing.acceptAllFiles';
const POLICIES = ['off', 'low', 'medium', 'high', 'all'];
const pendingTimers = new Map();
let output;
let warnedUnavailable = false;

const HIGH_SENSITIVITY_NAMES = [
  /^\.env(?:\.|$)/i,
  /(?:secret|credential|token|password|private.?key)/i,
  /(?:^|[._-])(?:auth|security|permissions?)(?:[._-]|$)/i,
  /^(?:id_rsa|id_ed25519)(?:\.|$)/i,
  /^(?:package(?:-lock)?\.json|npm-shrinkwrap\.json|yarn\.lock(?:\.yaml)?|pnpm-lock\.yaml|bun\.lockb?)$/i,
  /^(?:settings|tasks|launch)\.json$/i,
  /^(?:dockerfile|makefile)$/i,
  /\.(?:pem|key|p12|pfx|tf|tfvars|sh|bash|ps1|bat|cmd)$/i
];

const HIGH_SENSITIVITY_PATHS = [
  /(^|\/)\.github\/workflows\//i,
  /(^|\/)\.vscode\//i,
  /(^|\/)(?:terraform|k8s|kubernetes|helm|deploy|deployment|infrastructure)(\/|$)/i,
  /(^|\/)(?:auth|security|permissions?)(\/|$)/i
];

function sensitivityFor(uri) {
  const path = uri.path.replace(/\\/g, '/');
  const name = path.slice(path.lastIndexOf('/') + 1);

  if (
    HIGH_SENSITIVITY_NAMES.some((pattern) => pattern.test(name)) ||
    HIGH_SENSITIVITY_PATHS.some((pattern) => pattern.test(path))
  ) {
    return 'high';
  }

  if (/\.(?:md|mdx|txt|rst|adoc)$/i.test(name)) {
    return 'low';
  }

  return 'medium';
}

function policyAllows(policy, sensitivity) {
  if (policy === 'all') {
    return true;
  }

  const level = { low: 1, medium: 2, high: 3 };
  return level[sensitivity] <= (level[policy] || 0);
}

function clearTimer(key) {
  const timer = pendingTimers.get(key);
  if (timer) {
    clearTimeout(timer);
    pendingTimers.delete(key);
  }
}

async function keepFile(uri) {
  try {
    const commands = await vscode.commands.getCommands(true);
    if (!commands.includes(ACCEPT_FILE_COMMAND)) {
      if (!warnedUnavailable) {
        warnedUnavailable = true;
        const message = 'Auto-Keep could not find VS Code\'s chat "Keep File" command. Automatic keeping is unavailable in this editor version.';
        output.appendLine(message);
        void vscode.window.showWarningMessage(message);
      }
      return;
    }

    await vscode.commands.executeCommand(ACCEPT_FILE_COMMAND, uri);
    output.appendLine(`Requested Keep for ${uri.fsPath}`);
  } catch (error) {
    const message = `Could not keep ${uri.fsPath}: ${error instanceof Error ? error.message : String(error)}`;
    output.appendLine(message);
    void vscode.window.showWarningMessage('Auto-Keep could not automatically keep an agent edit. See the Auto-Keep output channel for details.');
  }
}

function scheduleKeep(document) {
  const config = vscode.workspace.getConfiguration('autoKeep');
  const policy = config.get('autoApproveSensitivity', 'off');
  if (!POLICIES.includes(policy) || policy === 'off') {
    return;
  }

  const sensitivity = sensitivityFor(document.uri);
  if (!policyAllows(policy, sensitivity)) {
    output.appendLine(`Skipped ${document.uri.fsPath} (${sensitivity} sensitivity; policy: ${policy})`);
    return;
  }

  const key = document.uri.toString();
  clearTimer(key);
  const delay = config.get('autoApproveDelay', 1200);
  const timer = setTimeout(() => {
    pendingTimers.delete(key);
    const latestPolicy = vscode.workspace.getConfiguration('autoKeep').get('autoApproveSensitivity', 'off');
    if (!POLICIES.includes(latestPolicy) || !policyAllows(latestPolicy, sensitivity)) {
      return;
    }
    void keepFile(document.uri);
  }, delay);
  pendingTimers.set(key, timer);
}

function activate(context) {
  output = vscode.window.createOutputChannel('Auto-Keep');
  context.subscriptions.push(output);

  const status = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 90);
  status.command = 'autoKeep.setApprovalPolicy';
  status.tooltip = 'Auto-Keep: click to change automatic keep sensitivity';
  context.subscriptions.push(status);

  const updateStatus = () => {
    const policy = vscode.workspace.getConfiguration('autoKeep').get('autoApproveSensitivity', 'off');
    status.text = `$(shield) Auto-Keep: ${policy}`;
    status.show();
  };
  updateStatus();
  context.subscriptions.push(vscode.workspace.onDidChangeConfiguration((event) => {
    if (event.affectsConfiguration('autoKeep')) {
      updateStatus();
    }
  }));

  context.subscriptions.push(vscode.workspace.onDidChangeTextDocument((event) => {
    if (event.contentChanges.length === 0 || event.document.uri.scheme !== 'file') {
      return;
    }
    scheduleKeep(event.document);
  }));

  context.subscriptions.push(vscode.commands.registerCommand('autoKeep.setApprovalPolicy', async () => {
    const selected = await vscode.window.showQuickPick(
      POLICIES.map((value) => ({
        label: value,
        description: {
          off: 'Do not automatically keep edits (default)',
          low: 'Keep documentation edits only',
          medium: 'Also keep ordinary source and test edits',
          high: 'Also keep sensitive configuration and automation edits',
          all: 'Keep every detected file edit'
        }[value]
      })),
      { placeHolder: 'Choose the highest sensitivity Auto-Keep may automatically keep' }
    );
    if (selected) {
      await vscode.workspace.getConfiguration('autoKeep').update(
        'autoApproveSensitivity',
        selected.label,
        vscode.ConfigurationTarget.Global
      );
    }
  }));

  context.subscriptions.push(vscode.commands.registerCommand('autoKeep.keepCurrentChatEdits', async () => {
    try {
      const commands = await vscode.commands.getCommands(true);
      if (!commands.includes(ACCEPT_ALL_COMMAND)) {
        void vscode.window.showWarningMessage('VS Code chat "Keep All Edits" is not available in this editor.');
        return;
      }
      await vscode.commands.executeCommand(ACCEPT_ALL_COMMAND);
    } catch (error) {
      output.appendLine(`Could not keep all current chat edits: ${error instanceof Error ? error.message : String(error)}`);
      void vscode.window.showWarningMessage('Auto-Keep could not keep the current chat edits. See the Auto-Keep output channel for details.');
    }
  }));
}

function deactivate() {
  for (const timer of pendingTimers.values()) {
    clearTimeout(timer);
  }
  pendingTimers.clear();
}

module.exports = { activate, deactivate };
