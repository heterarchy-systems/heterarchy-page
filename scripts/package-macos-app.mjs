#!/usr/bin/env node
/**
 * Deterministic macOS application bundle packager & installer for Heterarchy Desktop.
 *
 * Assembles `dist/mac-arm64/Heterarchy.app` from `electron-vite build` output and
 * the local `Electron.app` runtime, generates a Retina `.icns` icon via CoreGraphics
 * + `iconutil`, renames all helper bundles so macOS Dock/Activity Monitor/Notifications
 * identify the app as `Heterarchy` (`systems.heterarchy.desktop`), ad-hoc signs the
 * bundle inside-out, and optionally installs into `/Applications/Heterarchy.app`.
 */

import { execFileSync } from 'node:child_process';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const SCRIPT_DIR = dirname(fileURLToPath(import.meta.url));
const PROJECT_ROOT = resolve(SCRIPT_DIR, '..');

const APP_NAME = 'Heterarchy';
const BUNDLE_ID = 'systems.heterarchy.desktop';
const ICON_FILE = 'heterarchy.icns';
const INSTALL_TARGET = '/Applications/Heterarchy.app';
const INSTALLED_EXECUTABLE = join(INSTALL_TARGET, 'Contents', 'MacOS', APP_NAME);
const LSREGISTER_BIN =
  '/System/Library/Frameworks/CoreServices.framework/Frameworks/LaunchServices.framework/Support/lsregister';

const HELPER_SUFFIXES = ['', ' (GPU)', ' (Plugin)', ' (Renderer)'];

const ICON_SWIFT_SOURCE = `
import AppKit
import CoreGraphics
import Foundation

let outDir = CommandLine.arguments[1]
let sizes: [(String, Int)] = [
  ("icon_16x16.png", 16),
  ("icon_16x16@2x.png", 32),
  ("icon_32x32.png", 32),
  ("icon_32x32@2x.png", 64),
  ("icon_128x128.png", 128),
  ("icon_128x128@2x.png", 256),
  ("icon_256x256.png", 256),
  ("icon_256x256@2x.png", 512),
  ("icon_512x512.png", 512),
  ("icon_512x512@2x.png", 1024)
]

func renderIcon(px: Int) -> Data {
  let rep = NSBitmapImageRep(
    bitmapDataPlanes: nil,
    pixelsWide: px,
    pixelsHigh: px,
    bitsPerSample: 8,
    samplesPerPixel: 4,
    hasAlpha: true,
    isPlanar: false,
    colorSpaceName: .deviceRGB,
    bytesPerRow: 0,
    bitsPerPixel: 0
  )!
  NSGraphicsContext.saveGraphicsState()
  NSGraphicsContext.current = NSGraphicsContext(bitmapImageRep: rep)
  let ctx = NSGraphicsContext.current!.cgContext
  let s = CGFloat(px)
  ctx.clear(CGRect(x: 0, y: 0, width: s, height: s))

  let inset = s * 0.085
  let rect = CGRect(x: inset, y: inset, width: s - inset * 2, height: s - inset * 2)
  let radius = rect.width * 0.225
  let squircle = CGPath(roundedRect: rect, cornerWidth: radius, cornerHeight: radius, transform: nil)

  ctx.saveGState()
  ctx.addPath(squircle)
  ctx.clip()
  let cs = CGColorSpaceCreateDeviceRGB()
  let bgColors = [
    CGColor(red: 0.07, green: 0.10, blue: 0.20, alpha: 1.0),
    CGColor(red: 0.04, green: 0.05, blue: 0.11, alpha: 1.0)
  ] as CFArray
  let grad = CGGradient(colorsSpace: cs, colors: bgColors, locations: [0.0, 1.0])!
  ctx.drawLinearGradient(
    grad,
    start: CGPoint(x: rect.minX, y: rect.maxY),
    end: CGPoint(x: rect.maxX, y: rect.minY),
    options: []
  )
  ctx.restoreGState()

  ctx.saveGState()
  ctx.addPath(squircle)
  ctx.setStrokeColor(CGColor(red: 0.30, green: 0.52, blue: 0.96, alpha: 0.45))
  ctx.setLineWidth(max(1.0, s * 0.014))
  ctx.strokePath()
  ctx.restoreGState()

  // 3-stage Heterarchy DAG diamond graph (Coordinator -> 2 Parallel Workers -> Verifier)
  let pLeft = CGPoint(x: s * 0.28, y: s * 0.50)
  let pTop = CGPoint(x: s * 0.50, y: s * 0.68)
  let pBot = CGPoint(x: s * 0.50, y: s * 0.32)
  let pRight = CGPoint(x: s * 0.72, y: s * 0.50)

  ctx.setStrokeColor(CGColor(red: 0.35, green: 0.65, blue: 1.0, alpha: 0.92))
  ctx.setLineWidth(max(1.5, s * 0.036))
  ctx.setLineCap(.round)
  for (a, b) in [(pLeft, pTop), (pLeft, pBot), (pTop, pRight), (pBot, pRight), (pTop, pBot)] {
    ctx.move(to: a)
    ctx.addLine(to: b)
    ctx.strokePath()
  }

  let nodeRadius = max(2.0, s * 0.062)
  for (idx, pt) in [pLeft, pTop, pBot, pRight].enumerated() {
    let nodeRect = CGRect(x: pt.x - nodeRadius, y: pt.y - nodeRadius, width: nodeRadius * 2, height: nodeRadius * 2)
    let fill = idx == 3
      ? CGColor(red: 0.22, green: 0.86, blue: 0.64, alpha: 1.0)
      : CGColor(red: 0.24, green: 0.56, blue: 0.99, alpha: 1.0)
    ctx.setFillColor(fill)
    ctx.fillEllipse(in: nodeRect)
    ctx.setStrokeColor(CGColor(red: 0.94, green: 0.97, blue: 1.0, alpha: 1.0))
    ctx.setLineWidth(max(1.0, s * 0.018))
    ctx.strokeEllipse(in: nodeRect)
  }

  NSGraphicsContext.restoreGraphicsState()
  return rep.representation(using: .png, properties: [:])!
}

for (name, px) in sizes {
  let url = URL(fileURLWithPath: outDir).appendingPathComponent(name)
  try renderIcon(px: px).write(to: url)
}
`;

function run(cmd, args, cwd = PROJECT_ROOT) {
  execFileSync(cmd, args, { cwd, stdio: 'inherit' });
}

function plistSet(plistPath, keyPath, typeFlag, value) {
  execFileSync('/usr/bin/plutil', ['-replace', keyPath, typeFlag, value, plistPath], {
    stdio: 'pipe',
  });
}

function plistRemoveIfPresent(plistPath, keyPath) {
  try {
    execFileSync('/usr/bin/plutil', ['-remove', keyPath, plistPath], { stdio: 'pipe' });
  } catch {
    // Key absent; nothing to remove.
  }
}

function generateIcns(outputIcnsPath) {
  const scratch = mkdtempSync(join(tmpdir(), 'heterarchy-icon-'));
  try {
    const iconsetDir = join(scratch, 'Heterarchy.iconset');
    const swiftFile = join(scratch, 'render_icon.swift');
    mkdirSync(iconsetDir, { recursive: true });
    writeFileSync(swiftFile, ICON_SWIFT_SOURCE, 'utf-8');
    run('/usr/bin/swift', [swiftFile, iconsetDir]);
    run('/usr/bin/iconutil', ['-c', 'icns', iconsetDir, '-o', outputIcnsPath]);
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

function patchHelperBundles(frameworksDir) {
  for (const suffix of HELPER_SUFFIXES) {
    const oldBundleName = `Electron Helper${suffix}.app`;
    const newExecName = `${APP_NAME} Helper${suffix}`;
    const newBundleName = `${newExecName}.app`;
    const oldBundlePath = join(frameworksDir, oldBundleName);
    const newBundlePath = join(frameworksDir, newBundleName);
    if (!existsSync(oldBundlePath)) {
      continue;
    }
    renameSync(oldBundlePath, newBundlePath);

    const macosDir = join(newBundlePath, 'Contents', 'MacOS');
    const oldExecPath = join(macosDir, `Electron Helper${suffix}`);
    const newExecPath = join(macosDir, newExecName);
    if (existsSync(oldExecPath)) {
      renameSync(oldExecPath, newExecPath);
    }

    const helperPlist = join(newBundlePath, 'Contents', 'Info.plist');
    plistSet(helperPlist, 'CFBundleName', '-string', newExecName);
    plistSet(helperPlist, 'CFBundleDisplayName', '-string', newExecName);
    plistSet(helperPlist, 'CFBundleExecutable', '-string', newExecName);
    plistSet(helperPlist, 'CFBundleIdentifier', '-string', `${BUNDLE_ID}.helper`);
  }
}

function signBundleInsideOut(appBundlePath) {
  execFileSync('/usr/bin/xattr', ['-cr', appBundlePath], { stdio: 'pipe' });
  const frameworksDir = join(appBundlePath, 'Contents', 'Frameworks');

  const nestedTargets = [
    join(
      frameworksDir,
      'Electron Framework.framework/Versions/A/Helpers/chrome_crashpad_handler',
    ),
    join(frameworksDir, 'Electron Framework.framework/Versions/A/Libraries/libEGL.dylib'),
    join(frameworksDir, 'Electron Framework.framework/Versions/A/Libraries/libffmpeg.dylib'),
    join(frameworksDir, 'Electron Framework.framework/Versions/A/Libraries/libGLESv2.dylib'),
    join(
      frameworksDir,
      'Electron Framework.framework/Versions/A/Libraries/libvk_swiftshader.dylib',
    ),
    join(frameworksDir, 'Electron Framework.framework/Versions/A/Electron Framework'),
    join(frameworksDir, 'Electron Framework.framework'),
    join(frameworksDir, 'Mantle.framework/Versions/A/Mantle'),
    join(frameworksDir, 'Mantle.framework'),
    join(frameworksDir, 'ReactiveObjC.framework/Versions/A/ReactiveObjC'),
    join(frameworksDir, 'ReactiveObjC.framework'),
    join(frameworksDir, 'Squirrel.framework/Versions/A/Resources/ShipIt'),
    join(frameworksDir, 'Squirrel.framework/Versions/A/Squirrel'),
    join(frameworksDir, 'Squirrel.framework'),
    ...HELPER_SUFFIXES.map((suffix) => join(frameworksDir, `${APP_NAME} Helper${suffix}.app`)),
    appBundlePath,
  ];

  for (const target of nestedTargets) {
    if (existsSync(target)) {
      execFileSync('/usr/bin/xattr', ['-cr', target], { stdio: 'pipe' });
      run('/usr/bin/codesign', ['--force', '--sign', '-', target]);
    }
  }
  run('/usr/bin/codesign', ['--verify', '--deep', '--strict', appBundlePath]);
}

function sleepSync(ms) {
  Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function listRunningInstalledAppPids() {
  let rawPids;
  try {
    rawPids = execFileSync('/usr/bin/pgrep', ['-f', INSTALLED_EXECUTABLE], {
      encoding: 'utf-8',
      stdio: ['ignore', 'pipe', 'ignore'],
    });
  } catch {
    return [];
  }
  const candidates = rawPids
    .split(/\s+/)
    .map((token) => Number.parseInt(token, 10))
    .filter((pid) => Number.isSafeInteger(pid) && pid > 0 && pid !== process.pid && pid !== process.ppid);
  const matched = [];
  for (const pid of candidates) {
    try {
      const cmd = execFileSync('/bin/ps', ['-o', 'command=', '-p', String(pid)], {
        encoding: 'utf-8',
        stdio: ['ignore', 'pipe', 'ignore'],
      }).trim();
      if (cmd === INSTALLED_EXECUTABLE || cmd.startsWith(`${INSTALLED_EXECUTABLE} `)) {
        matched.push(pid);
      }
    } catch {
      // Process already exited.
    }
  }
  return matched;
}

function waitForInstalledAppExit(timeoutMs, intervalMs = 150) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (listRunningInstalledAppPids().length === 0) {
      return true;
    }
    sleepSync(intervalMs);
  }
  return listRunningInstalledAppPids().length === 0;
}

function stopRunningInstalledApp() {
  const initialPids = listRunningInstalledAppPids();
  if (initialPids.length === 0) {
    return false;
  }
  console.log(
    `Stopping running ${APP_NAME}.app (PID ${initialPids.join(', ')}) before replacing bundle...`,
  );
  try {
    execFileSync('/usr/bin/osascript', ['-e', `tell application id "${BUNDLE_ID}" to quit`], {
      stdio: 'ignore',
    });
  } catch {
    // Fall back to SIGTERM below if AppleScript quit fails.
  }
  if (waitForInstalledAppExit(1500)) {
    return true;
  }
  for (const pid of listRunningInstalledAppPids()) {
    try {
      process.kill(pid, 'SIGTERM');
    } catch {
      // Process already exited.
    }
  }
  if (!waitForInstalledAppExit(2500)) {
    const remaining = listRunningInstalledAppPids();
    console.warn(
      `Warning: ${APP_NAME}.app still running (PID ${remaining.join(', ')}) after graceful stop timeout.`,
    );
  }
  return true;
}

function assertNotSymlinkIfPresent(targetPath) {
  try {
    const stat = lstatSync(targetPath);
    if (stat.isSymbolicLink()) {
      throw new Error(`Refusing to operate on symbolic link at ${targetPath}`);
    }
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === 'ENOENT') {
      return;
    }
    throw error;
  }
}

function installStagedAppAtomically(stagedAppPath, { noRelaunch, shouldRelaunch }) {
  console.log(`5. Installing to ${INSTALL_TARGET}...`);
  assertNotSymlinkIfPresent(INSTALL_TARGET);
  const installScratch = mkdtempSync(join('/Applications', '.heterarchy-install-'));
  const tmpInstall = join(installScratch, `${APP_NAME}.app`);
  const backupPath = join(installScratch, `${APP_NAME}.previous.app`);
  try {
    run('/usr/bin/ditto', ['--norsrc', '--noextattr', stagedAppPath, tmpInstall]);
    execFileSync('/usr/bin/xattr', ['-cr', tmpInstall], { stdio: 'pipe' });
    run('/usr/bin/codesign', ['--verify', '--deep', '--strict', tmpInstall]);
    const wasRunning = stopRunningInstalledApp();
    assertNotSymlinkIfPresent(INSTALL_TARGET);

    let backedUpExisting = false;
    if (existsSync(INSTALL_TARGET)) {
      renameSync(INSTALL_TARGET, backupPath);
      backedUpExisting = true;
    }
    try {
      renameSync(tmpInstall, INSTALL_TARGET);
    } catch (swapError) {
      if (backedUpExisting && existsSync(backupPath) && !existsSync(INSTALL_TARGET)) {
        renameSync(backupPath, INSTALL_TARGET);
      }
      throw swapError;
    }

    if (existsSync(LSREGISTER_BIN)) {
      execFileSync(LSREGISTER_BIN, ['-f', INSTALL_TARGET], { stdio: 'pipe' });
    }
    console.log(`Installed native macOS app: ${INSTALL_TARGET}`);
    if (!noRelaunch && (wasRunning || shouldRelaunch)) {
      console.log(`6. Launching refreshed ${INSTALL_TARGET}...`);
      run('/usr/bin/open', ['-a', INSTALL_TARGET]);
    }
  } finally {
    rmSync(installScratch, { recursive: true, force: true });
  }
}

function main() {
  if (process.platform !== 'darwin') {
    throw new Error('package-macos-app.mjs only supports macOS (darwin)');
  }
  const args = new Set(process.argv.slice(2));
  const skipBuild = args.has('--skip-build');
  const shouldInstall = args.has('--install');
  const shouldRelaunch = args.has('--relaunch');
  const noRelaunch = args.has('--no-relaunch');

  const pkgJson = JSON.parse(readFileSync(join(PROJECT_ROOT, 'package.json'), 'utf-8'));
  const version = typeof pkgJson.version === 'string' ? pkgJson.version.trim() : '';
  if (version.length === 0) {
    throw new Error('package.json version is required for macOS release packaging');
  }

  if (!skipBuild) {
    console.log('1. Building production Electron main, preload, and renderer bundles...');
    run('npm', ['run', 'build']);
  }

  const electronTemplateApp = join(
    PROJECT_ROOT,
    'node_modules',
    'electron',
    'dist',
    'Electron.app',
  );
  if (!existsSync(electronTemplateApp)) {
    throw new Error(`Electron.app template not found at ${electronTemplateApp}`);
  }

  const outDir = join(PROJECT_ROOT, 'dist', `mac-${process.arch}`);
  const finalDistAppPath = join(outDir, `${APP_NAME}.app`);
  const buildScratch = mkdtempSync(join(tmpdir(), 'heterarchy-macos-bundle-'));
  const stagedAppPath = join(buildScratch, `${APP_NAME}.app`);

  try {
    console.log(`2. Assembling ${APP_NAME}.app in clean non-FileProvider workspace...`);
    run('/usr/bin/ditto', ['--norsrc', '--noextattr', electronTemplateApp, stagedAppPath]);

    const contentsDir = join(stagedAppPath, 'Contents');
    const resourcesDir = join(contentsDir, 'Resources');
    const macosDir = join(contentsDir, 'MacOS');
    const frameworksDir = join(contentsDir, 'Frameworks');

    rmSync(join(resourcesDir, 'default_app.asar'), { force: true });
    rmSync(join(resourcesDir, 'electron.icns'), { force: true });

    console.log('3. Generating Retina Heterarchy.icns icon...');
    generateIcns(join(resourcesDir, ICON_FILE));

    const appResourcesDir = join(resourcesDir, 'app');
    mkdirSync(appResourcesDir, { recursive: true });
    run('/usr/bin/ditto', [
      '--norsrc',
      '--noextattr',
      join(PROJECT_ROOT, 'out'),
      join(appResourcesDir, 'out'),
    ]);
    writeFileSync(
      join(appResourcesDir, 'package.json'),
      `${JSON.stringify(
        {
          name: APP_NAME,
          productName: APP_NAME,
          version,
          private: true,
          type: 'module',
          main: './out/main/index.js',
        },
        null,
        2,
      )}\n`,
      'utf-8',
    );

    renameSync(join(macosDir, 'Electron'), join(macosDir, APP_NAME));
    patchHelperBundles(frameworksDir);

    const mainPlist = join(contentsDir, 'Info.plist');
    plistRemoveIfPresent(mainPlist, 'ElectronAsarIntegrity');
    plistSet(mainPlist, 'CFBundleName', '-string', APP_NAME);
    plistSet(mainPlist, 'CFBundleDisplayName', '-string', APP_NAME);
    plistSet(mainPlist, 'CFBundleExecutable', '-string', APP_NAME);
    plistSet(mainPlist, 'CFBundleIdentifier', '-string', BUNDLE_ID);
    plistSet(mainPlist, 'CFBundleIconFile', '-string', ICON_FILE);
    plistSet(mainPlist, 'CFBundleShortVersionString', '-string', version);
    plistSet(mainPlist, 'CFBundleVersion', '-string', version);

    console.log('4. Signing and verifying bundle integrity...');
    signBundleInsideOut(stagedAppPath);

    rmSync(finalDistAppPath, { recursive: true, force: true });
    mkdirSync(outDir, { recursive: true });
    run('/usr/bin/ditto', ['--norsrc', '--noextattr', stagedAppPath, finalDistAppPath]);
    console.log(`Packaged bundle ready: ${finalDistAppPath}`);

    if (shouldInstall) {
      installStagedAppAtomically(stagedAppPath, { noRelaunch, shouldRelaunch });
    }
  } finally {
    rmSync(buildScratch, { recursive: true, force: true });
  }
}

main();
