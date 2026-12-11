'use strict';

function registerTodoIpc(handle, { ctx }) {
  handle('todo:list', (filters) => ctx.todos.list(filters));
  handle('todo:get', (id) => ctx.todos.get(id));
  handle('todo:create', (input) => ctx.todos.create(input));
  handle('todo:update', (id, input) => ctx.todos.update(id, input));
  handle('todo:toggle', (id, completed) => ctx.todos.toggle(id, completed));
  handle('todo:remove', (id) => ctx.todos.remove(id));
  handle('todo:stats', (today) => ctx.todos.stats(today));
  handle('todo:calendar', (month) => ctx.todos.calendar(month));
  handle('todo:categories', () => ctx.todos.categories());
}

module.exports = { registerTodoIpc };
