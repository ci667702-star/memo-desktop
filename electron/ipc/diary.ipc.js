'use strict';
const path = require('node:path');
const { app, dialog } = require('electron');
const v = require('../services/validate');
const exporter = require('../services/export.service');

function registerDiaryIpc(handle, { ctx, getWindow, revealable, duringDialog = (fn) => fn() }) {
  handle('diary:list', (filters) => ctx.diaries.list(filters));
  handle('diary:recent', (limit) => ctx.diaries.recent(limit));
  handle('diary:get', (id) => ctx.diaries.get(id));
  handle('diary:create', (input) => ctx.diaries.create(input));
  handle('diary:update', (id, input) => ctx.diaries.update(id, input));
  handle('diary:remove', (id) => ctx.diaries.remove(id));
  handle('diary:calendar', (month) => ctx.diaries.calendar(month));
  handle('diary:tags', () => ctx.diaries.tags());

  let fontCss = null;

  /**
   * Exports one, several or all entries. The user picks the folder and can edit
   * the suggested file name in the native save dialog.
   */
  handle('diary:export', async (request) => {
    const req = v.obj(request);
    const format = v.oneOf(req.format, ['txt', 'pdf'], { label: '형식' });
    const scope = v.oneOf(req.scope, ['single', 'selected', 'all'], { label: '범위' });
    const diaries = scope === 'all' ? ctx.diaries.getAll() : ctx.diaries.getMany(req.ids);
    if (diaries.length === 0) v.fail('내보낼 일기가 없습니다.');

    const lastDir = ctx.settings.getInternal('lastExportDir');
    const dir = typeof lastDir === 'string' && lastDir ? lastDir : app.getPath('documents');
    const filters =
      format === 'pdf' ? [{ name: 'PDF 문서', extensions: ['pdf'] }] : [{ name: '텍스트 파일', extensions: ['txt'] }];
    const result = await duringDialog(() =>
      dialog.showSaveDialog(getWindow(), {
        title: `일기 ${format.toUpperCase()}로 내보내기`,
        defaultPath: path.join(dir, exporter.defaultExportName({ scope, format, diaries })),
        buttonLabel: '내보내기',
        filters,
      })
    );
    if (result.canceled || !result.filePath) return { canceled: true };

    let target = result.filePath;
    if (path.extname(target).toLowerCase() !== `.${format}`) target += `.${format}`;

    if (format === 'txt') {
      await exporter.writeTxt(target, exporter.buildTxt(diaries));
    } else {
      if (fontCss === null) fontCss = exporter.loadFontCss();
      await exporter.renderPdf(exporter.buildPdfHtml(diaries, { fontCss }), target);
    }
    ctx.settings.setInternal('lastExportDir', path.dirname(target));
    revealable.add(target);
    return { canceled: false, path: target, fileName: path.basename(target), count: diaries.length, format };
  });
}

module.exports = { registerDiaryIpc };
