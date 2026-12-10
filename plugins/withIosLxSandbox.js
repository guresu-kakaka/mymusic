const fs = require('fs');
const path = require('path');
const {
  withDangerousMod,
  withXcodeProject,
  IOSConfig,
} = require('@expo/config-plugins');

const FILES = ['LxSandboxModule.h', 'LxSandboxModule.m'];

/**
 * Expo Config Plugin:
 * Injects the native iOS WKWebView LX Music sandbox (LxSandboxModule.h/.m)
 * into the generated Xcode project during `expo prebuild --platform ios`.
 */
function withIosLxSandbox(config) {
  config = withDangerousMod(config, [
    'ios',
    async (modConfig) => {
      const projectRoot = modConfig.modRequest.projectRoot;
      const platformRoot = modConfig.modRequest.platformProjectRoot;
      const projectName = modConfig.modRequest.projectName;
      const srcDir = path.join(projectRoot, 'native-ios');
      const destDir = path.join(platformRoot, projectName);

      fs.mkdirSync(destDir, { recursive: true });
      for (const file of FILES) {
        const src = path.join(srcDir, file);
        const dest = path.join(destDir, file);
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, dest);
        }
      }
      return modConfig;
    },
  ]);

  config = withXcodeProject(config, (modConfig) => {
    const project = modConfig.modResults;
    const projectName = modConfig.modRequest.projectName;
    const target = IOSConfig.XcodeUtils.getApplicationNativeTarget({
      project,
      projectName,
    });
    const groupPath = projectName;

    for (const file of FILES) {
      const filePath = `${projectName}/${file}`;
      if (file.endsWith('.m')) {
        IOSConfig.XcodeUtils.addBuildSourceFileToGroup({
          filepath: filePath,
          groupName: groupPath,
          project,
          targetUuid: target.uuid,
        });
      } else {
        IOSConfig.XcodeUtils.addFileToGroupAndLink({
          filepath: filePath,
          groupName: groupPath,
          project,
          targetUuid: target.uuid,
          addFileToProject({ project: proj, file: f }) {
            proj.addToPbxFileReferenceSection(f);
          },
        });
      }
    }

    // Ensure WebKit.framework is linked for WKWebView
    try {
      project.addFramework('WebKit.framework', {
        target: target.uuid,
        link: true,
      });
    } catch {
      // Framework may already be present
    }

    return modConfig;
  });

  return config;
}

module.exports = withIosLxSandbox;
