// Records where the project folder is, so the built Hazri HQ.exe knows where to start HQ from.
const { writeFileSync } = require('node:fs');
const path = require('node:path');
const repo = path.resolve(__dirname, '..', '..');
writeFileSync(path.join(__dirname, 'repo-path.json'), JSON.stringify({ repo }, null, 2));
console.log('Hazri HQ will start from', repo);
