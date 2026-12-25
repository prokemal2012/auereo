import { access, readFile } from 'node:fs/promises';

const requiredFiles = [
  'server.js',
  'README.md',
  'DEPLOY-SPACESHIP.md',
  'scripts/smoke-auth.js',
  'public/index.html',
  'public/signin.html',
  'public/signup.html',
  'public/verify.html',
  'public/forgot-password.html',
  'public/reset-password.html',
  'public/signin/index.html',
  'public/signup/index.html',
  'public/verify/index.html',
  'public/developers/index.html',
  'public/account/index.html',
  'public/build/landing-react.js',
  'public/build/auth-react.js',
  'public/build/account-react.js',
  'public/build/dashboard-react.js',
  'public/build/developer-react.js',
  'public/build/info-react.js',
  'public/build/authorize.js',
  'public/help.html',
  'public/terms.html',
  'public/privacy-policy.html',
  'public/auereo-product.mp4',
  'public/auereo-product-poster.webp',
  'public/heroui.css',
  'public/styles.css',
  'public/auereo-sso.js'
];

await Promise.all(requiredFiles.map(file => access(file)));
const packageJson = JSON.parse(await readFile('package.json', 'utf8'));
const requiredDependencies = ['@heroui/react', '@heroui/styles', '@gravity-ui/icons', 'mysql2', 'react', 'react-dom'];
const missing = requiredDependencies.filter(name => !packageJson.dependencies?.[name]);

if (missing.length) throw new Error(`Missing production dependencies: ${missing.join(', ')}`);
if (!String(packageJson.engines?.node || '').includes('20')) throw new Error('Auereo requires Node.js 20 or newer.');
console.log(`Auereo build validated: ${requiredFiles.length} files and ${requiredDependencies.length} runtime dependencies.`);
