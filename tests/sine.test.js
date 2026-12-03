'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-sine-'));
const { parseVacancies, isPrivateIp, assertSafeUrl } = require('../server/sine.js');

// Mirrors the structure of the Governo de Goiás "Retomada" pages (TablePress tables).
const FIXTURE = `
<table><tr><td>Vagas de emprego RIO VERDE - SINE - Goiás</td><td></td></tr>
<tr><td></td><td></td></tr>
<tr><th>Descrição</th><th>Quantidade de Vagas</th><th>MÉDIA SALARIAL</th><th>OBSERVAÇÕES</th></tr>
<tr><td>AÇOUGUEIRO</td><td>2</td><td>2359 + BENEFÍCIOS</td><td>COM EXP</td></tr>
<tr><td>AJUDANTE DE OBRAS</td><td>1</td><td>A/C</td><td>SEM EXP.</td></tr>
<tr><td>T o T a L</td><td>922</td><td></td><td></td></tr>
<tr><td>vaptvupt.go.gov.br/agendamento - SINE VAGAS DE EMPREGO</td><td></td></tr>
<tr><td></td><td></td><td></td><td></td></tr></table>
<table><tr><td>Vagas de emprego Posto SINE - Goias - EXCLUSIVAS PARA PcD</td></tr>
<tr><td>Descrição</td><td>Quantidade</td><td>Salário</td><td>Obs</td></tr>
<tr><td>AUXILIAR DE LIMPEZA</td><td>3</td><td>1639 &amp; BENEFÍCIOS</td><td>SEM EXP</td></tr>
<tr><td>ATUALIZADO EM: 14/10/2026</td><td></td></tr><tr><td>TOTAL VAGAS PCD</td><td>13</td></tr></table>`;

test('parses regular and PcD vacancies with quantities and title-cased cargos', () => {
  const v = parseVacancies(FIXTURE);
  assert.equal(v.length, 3);
  assert.deepEqual(v[0], { title: 'Açougueiro', qty: 2, salary: '2359 + BENEFÍCIOS', notes: 'COM EXP', pcd: false });
  assert.equal(v[1].title, 'Ajudante de Obras');
  assert.equal(v[2].pcd, true);
  assert.equal(v[2].qty, 3);
  assert.equal(v[2].salary, '1639 & BENEFÍCIOS');
});

test('returns no vacancies for a "Sem vagas" page', () => {
  assert.deepEqual(parseVacancies('<p>Sem vagas</p>'), []);
});

test('SSRF guard blocks private addresses, http and unknown hosts', async () => {
  assert.ok(isPrivateIp('127.0.0.1'));
  assert.ok(isPrivateIp('10.1.2.3'));
  assert.ok(isPrivateIp('192.168.0.10'));
  assert.ok(isPrivateIp('::ffff:127.0.0.1'));
  assert.ok(!isPrivateIp('200.198.0.10'));
  await assert.rejects(assertSafeUrl('http://goias.gov.br/'), /https/);
  await assert.rejects(assertSafeUrl('https://example.com/'), /não permitido/);
});
