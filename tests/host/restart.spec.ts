import { describe, expect, it } from 'vitest'
import { buildPosixRestartScript, buildWindowsRestartScript, macAppBundle } from '../../src/host/restart'

const windowsExe = 'C:\\Program Files\\DeepSeek Harness\\DeepSeek Harness.exe'

describe('restart helpers', () => {
  it('quotes the Windows executable path for WScript.Shell.Run', () => {
    const script = buildWindowsRestartScript({
      helperLog: 'C:\\Users\\测试 用户\\.dsh\\client-kit\\restart\\restart-events.log',
      exe: windowsExe,
      image: 'DeepSeek Harness.exe',
    }).join('\r\n')
    expect(script).toContain('exePath = "C:\\Program Files\\DeepSeek Harness\\DeepSeek Harness.exe"')
    expect(script).toContain('sh.Run """" & exePath & """", 1, False')
    expect(script).toContain('sh.Run "taskkill /IM """ & imageName & """ /F", 0, True')
  })

  it('derives the macOS application bundle', () => {
    expect(macAppBundle('/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'))
      .toBe('/Applications/DeepSeek Harness.app')
    expect(macAppBundle('/usr/local/bin/deepseek-harness')).toBe(null)
  })

  it('builds a macOS helper that terminates the app and opens the bundle', () => {
    const exe = '/Applications/DeepSeek Harness.app/Contents/MacOS/DeepSeek Harness'
    const script = buildPosixRestartScript({
      helperLog: '/Users/me/.dsh/client-kit/restart/restart-events.log',
      exe,
      image: 'DeepSeek Harness',
      pid: 4321,
      platform: 'darwin',
    }).join('\n')
    expect(script).toContain('kill -TERM 4321')
    expect(script).toContain("open -n '/Applications/DeepSeek Harness.app'")
  })

  it('builds a Linux helper that relaunches the executable', () => {
    const exe = '/opt/DeepSeek Harness/deepseek-harness'
    const script = buildPosixRestartScript({
      helperLog: '/home/me/.dsh/client-kit/restart/restart-events.log',
      exe,
      image: 'deepseek-harness',
      pid: 99,
      platform: 'linux',
    }).join('\n')
    expect(script).toContain('kill -TERM 99')
    expect(script).toContain("setsid '/opt/DeepSeek Harness/deepseek-harness'")
    expect(script).toContain('command -v setsid')
  })

  it('escapes single quotes in POSIX paths', () => {
    const script = buildPosixRestartScript({
      helperLog: '/tmp/log',
      exe: "/opt/it's/DeepSeek Harness",
      image: 'DeepSeek Harness',
      pid: 7,
      platform: 'linux',
    }).join('\n')
    expect(script).toContain("'/opt/it'\\''s/DeepSeek Harness'")
  })
})
