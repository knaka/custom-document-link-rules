import * as assert from 'assert';
import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import * as vscode from 'vscode';

const configSection = 'custom-document-link-rules';

// Write `text` to a temporary file, apply `rules`, and return the links that
// VS Code's link providers find in the file, resolved.
async function linksFor(rules: unknown[], text: string): Promise<vscode.DocumentLink[]> {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'cdlr-'));
  const file = path.join(dir, 'doc.txt');
  fs.writeFileSync(file, text);
  await vscode.workspace.getConfiguration(configSection).update('rules', rules, vscode.ConfigurationTarget.Global);
  const document = await vscode.workspace.openTextDocument(file);
  return vscode.commands.executeCommand<vscode.DocumentLink[]>(
    'vscode.executeLinkProvider', document.uri, 100,
  );
}

// The URL that VS Code opens when a link to a web page is clicked.
function openedHref(link: vscode.DocumentLink): string | undefined {
  return link.target && encodeURI(link.target.toString(true));
}

suite('Extension Test Suite', () => {
  suiteSetup(async () => {
    await vscode.extensions.getExtension('ayutaya.custom-document-link-rules')?.activate();
  });

  teardown(async () => {
    await vscode.workspace.getConfiguration(configSection).update('rules', undefined, vscode.ConfigurationTarget.Global);
  });

  test('url rule links the capture group to a web page', async () => {
    const links = await linksFor(
      [{ pattern: '\\b([A-Z]+-\\d+)\\b', url: 'https://example.com/browse/$1' }],
      'see ABC-123 here',
    );
    assert.strictEqual(links.length, 1);
    assert.strictEqual(openedHref(links[0]), 'https://example.com/browse/ABC-123');
    assert.strictEqual(links[0].range.start.character, 4);
    assert.strictEqual(links[0].range.end.character, 11);
  });

  test('url rule interpolates templates', async () => {
    const links = await linksFor(
      [{ pattern: 'search:(\\S+)', url: 'https://example.com/search?q=${match[1].replace(/_/g, " ")}&lang=en' }],
      'search:foo_bar',
    );
    assert.strictEqual(links.length, 1);
    assert.strictEqual(openedHref(links[0]), 'https://example.com/search?q=foo%20bar&lang=en');
  });

  test('url rule refuses schemes other than http and https', async () => {
    const links = await linksFor(
      [{ pattern: 'cmd:(\\S+)', url: 'command:$1' }, { pattern: 'nourl:(\\S+)', url: '$1' }],
      'cmd:workbench.action.quit nourl:foo',
    );
    assert.strictEqual(links.length, 0);
  });

  test('filePath rule still links to a file', async () => {
    const links = await linksFor([{ pattern: 'file:(\\S+)' }], 'file:other.txt');
    assert.strictEqual(links.length, 1);
    assert.strictEqual(path.basename(links[0].target?.fsPath ?? ''), 'other.txt');
  });
});
