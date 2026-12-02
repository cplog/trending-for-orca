import { spawn } from 'node:child_process'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { fetchInsight, fetchPanelTrending, fetchTrending } from './trending.mjs'

const bad = (message) => Object.assign(new Error(message), { code: 'invalid_params' })

// First marker file found wins. Values are the panel's language options.
const MARKERS = [
  ['Cargo.toml', 'rust'],
  ['go.mod', 'go'],
  ['tsconfig.json', 'typescript'],
  ['package.json', 'javascript'],
  ['pyproject.toml', 'python'],
  ['requirements.txt', 'python'],
  ['build.gradle.kts', 'kotlin'],
  ['pom.xml', 'java'],
  ['build.gradle', 'java'],
  ['Package.swift', 'swift'],
  ['Gemfile', 'ruby'],
  ['composer.json', 'php']
]
export const detectLanguage = (dir, exists = existsSync) =>
  MARKERS.find(([file]) => exists(join(dir, file)))?.[1] ?? null

export function cloneUrl(fullName) {
  if (typeof fullName !== 'string' || !/^(?!\.+\/)[\w.-]{1,100}\/(?!\.+$)[\w.-]{1,100}$/.test(fullName)) throw bad('invalid repository name')
  return `https://github.com/${fullName}.git`
}

async function copyRepository({ fullName }) {
  const url = cloneUrl(fullName)
  const [command, ...args] = process.platform === 'win32' ? ['clip.exe']
    : process.platform === 'darwin' ? ['pbcopy']
    : process.env.WAYLAND_DISPLAY ? ['wl-copy'] : ['xclip', '-selection', 'clipboard']
  await new Promise((resolve, reject) => {
    const child = spawn(command, args, { stdio: ['pipe', 'ignore', 'ignore'], windowsHide: true })
    child.once('error', reject)
    child.stdin.once('error', reject)
    child.once('close', code => code === 0 ? resolve() : reject(new Error('Clipboard command failed')))
    child.stdin.end(url)
  })
  return {}
}

const compact = new Intl.NumberFormat('en', { notation: 'compact', maximumFractionDigits: 1 })

export default function activate(orca) {
  orca.panels.handle('repository.copy', copyRepository)
  orca.panels.handle('trending.insight', ({ fullName }, { signal }) => fetchInsight(fullName, signal))
  orca.panels.handle('trending.list', ({ since, language }, { signal }) => fetchPanelTrending(since, language, signal))

  // Language of the focused workspace, from marker files in its folder. Local workspaces only.
  orca.panels.handle('workspace.language', async () => {
    const context = await orca.host.call('workspace.readContext', {})
    if (!context?.workspaceId) return { language: null, name: null }
    const { workspaces } = await orca.host.call('workspace.list', {})
    const workspace = workspaces.find((w) => w.id === context.workspaceId)
    const local = workspace && (workspace.hostId === null || workspace.hostId === 'local')
    return { language: local ? detectLanguage(workspace.path) : null, name: context.displayName }
  })

  orca.commands.register('trending.refresh', () => {
    orca.panels.post('trending.refresh', {})
    void updateStatus()
    return 'Refreshing GitHub Trending'
  })

  async function updateStatus() {
    try {
      const [top] = await fetchTrending('daily', '', AbortSignal.timeout(20000))
      if (!top) return
      await orca.host.call('statusBar.update', {
        id: 'top',
        text: `${top.fullName} +${compact.format(top.starsInPeriod)}`,
        tooltip: `Top trending on GitHub today: ${top.fullName}. Click to show or hide the side panel.`
      })
    } catch (error) {
      orca.log(`status bar update failed: ${error.message}`)
    }
  }
  void updateStatus()
  const timer = setInterval(updateStatus, 30 * 60 * 1000)
  timer.unref()
}
