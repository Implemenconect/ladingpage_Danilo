'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');

process.env.DATA_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'portal-evg-'));
const { mapCourse } = require('../server/evg.js');

// Shape returned by https://api-evg.enap.gov.br/v1/busca?resource_type=curso
const record = (over = {}) => ({
  resource_id: 1,
  resource_type: 'curso',
  attributes: {
    id_curso: 1196,
    tx_nome_curso: 'Como conseguir um novo emprego',
    tx_slug: 'como-conseguir-um-novo-emprego',
    tp_situacao_curso: 'A',
    tp_visible: true,
    qt_carga_horaria_minima: 20,
    tx_apresentacao: 'Aprenda a   montar currículo\n e se preparar para entrevistas.',
    tx_url_imagem_curso: 'https://cdn.evg.gov.br/cursos/1196_EVG/imagem_curso_1196.jpg',
    dt_lancamento: '2024-05-01T00:00:00.000Z',
    ...over,
  },
});

test('maps an active course into a free online course with its EV.G link', () => {
  const c = mapCourse(record(), 'Desenvolvimento pessoal e carreira');
  assert.equal(c.key, 'evg:1196');
  assert.equal(c.data.name, 'Como conseguir um novo emprego');
  assert.equal(c.data.url, 'https://www.escolavirtual.gov.br/cursos/como-conseguir-um-novo-emprego');
  assert.equal(c.data.hours, '20h');
  assert.equal(c.data.modality, 'online');
  assert.equal(c.data.is_free, 1);
  assert.equal(c.data.category, 'Desenvolvimento pessoal e carreira');
  assert.equal(c.data.description, 'Aprenda a montar currículo e se preparar para entrevistas.');
});

test('skips inactive, hidden or incomplete courses and drops non-https images', () => {
  assert.equal(mapCourse(record({ tp_situacao_curso: 'I' }), 'x'), null);
  assert.equal(mapCourse(record({ tp_visible: false }), 'x'), null);
  assert.equal(mapCourse(record({ tx_slug: '' }), 'x'), null);
  assert.equal(mapCourse(record({ tx_url_imagem_curso: 'http://inseguro/img.png' }), 'x').data.image, '');
});
