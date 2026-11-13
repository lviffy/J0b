import { defineConfig } from 'wxt';

export default defineConfig({
  modules: ['@wxt-dev/module-react'],
  manifest: {
    name: 'PlacementOS Copilot',
    description:
      'Active-tab JD clipper, Hiring Velocity signal checker, and human-in-the-loop ATS autofill copilot.',
    version: '0.1.0',
    permissions: ['activeTab', 'storage', 'sidePanel', 'scripting'],
    host_permissions: [
      'http://localhost:3000/*',
      'https://*.linkedin.com/*',
      'https://boards.greenhouse.io/*',
      'https://job-boards.greenhouse.io/*',
      'https://jobs.lever.co/*',
      'https://jobs.ashbyhq.com/*',
      'https://*.myworkdayjobs.com/*',
    ],
    action: {
      default_title: 'PlacementOS Copilot',
    },
    side_panel: {
      default_path: 'sidepanel.html',
    },
  },
});
