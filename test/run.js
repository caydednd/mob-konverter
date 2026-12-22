'use strict';
const fs = require('fs');
const path = require('path');
const { parseStatblock } = require('../src/parser');

const file = process.argv[2] || 'goblin-boss.txt';
const text = fs.readFileSync(path.join(__dirname, 'fixtures', file), 'utf8');
console.log(JSON.stringify(parseStatblock(text), null, 2));
