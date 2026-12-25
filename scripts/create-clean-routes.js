import {copyFile, mkdir} from 'node:fs/promises';
import {dirname} from 'node:path';

const routes = [
  'account', 'apps', 'activity', 'security', 'sessions', 'profile', 'preferences', 'privacy',
  'developers', 'docs', 'help', 'terms', 'privacy-policy',
  'signin', 'signup', 'verify', 'forgot-password', 'reset-password',
  'authorize', 'oauth-callback'
];

await Promise.all(routes.map(async route => {
  const target = `public/${route}/index.html`;
  await mkdir(dirname(target), {recursive: true});
  await copyFile(`public/${route}.html`, target);
}));

console.log(`Created ${routes.length} clean URL routes.`);
