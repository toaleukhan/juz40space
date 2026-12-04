import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { act, createElement } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import Sidebar from './Sidebar';

globalThis.IS_REACT_ACT_ENVIRONMENT = true;

// Жоғарғы панель: рөлге қарай сілтемелер, белсенді бөлім, бөлімнің шапкасы.
describe('Жоғарғы панель мен шапка', () => {
  let host;
  let root;
  const mount = (path, user) => {
    localStorage.setItem('user', JSON.stringify(user));
    act(() => {
      root = createRoot(host);
      root.render(createElement(MemoryRouter, { initialEntries: [path] }, createElement(Sidebar)));
    });
  };
  const labels = () => [...host.querySelectorAll('.js-nav a')].map((a) => a.textContent);

  beforeEach(() => {
    host = document.createElement('div');
    document.body.appendChild(host);
  });
  afterEach(() => {
    act(() => root.unmount());
    host.remove();
    localStorage.clear();
  });

  it('медиадан басқаның бәріне тек Шоқжұлдыз', () => {
    mount('/quizzes', { role: 'admin', fullName: 'Толеухан Жеңіс' });
    expect(labels()).toEqual(['Шоқжұлдыз']);
    expect(host.querySelector('.js-nav a.is-on').textContent).toBe('Шоқжұлдыз');
    expect(host.querySelector('.js-hero h1').textContent).toBe('Шоқжұлдыз');
    expect(host.querySelector('.js-hero__eyebrow').textContent).toBe('Сәлем, Жеңіс');
  });

  it('медиаға тек TikTok жарысы', () => {
    mount('/tiktok', { role: 'media', fullName: 'Ахметов Ерлан' });
    expect(labels()).toEqual(['TikTok жарысы']);
  });

  it('ойын нәтижесінде де Шоқжұлдыз белсенді емес, шапка өзгереді', () => {
    mount('/games/5/results', { role: 'teacher', fullName: 'Хидирова Фатима' });
    expect(host.querySelector('.js-hero h1').textContent).toBe('Ойын нәтижесі');
  });
});
