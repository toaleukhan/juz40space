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

  it('басқарушыға барлық бөлім көрінеді, белсендісі белгіленеді', () => {
    mount('/curators', { role: 'admin', fullName: 'Толеухан Жеңіс' });
    expect(labels()).toEqual(['Кесте', 'СТ жазбалар', 'Кураторлар', 'Дэшборд', 'Викторина', 'CustDev']);
    expect(host.querySelector('.js-nav a.is-on').textContent).toBe('Кураторлар');
    expect(host.querySelector('.js-hero h1').textContent).toBe('Кураторлар базасы');
    expect(host.querySelector('.js-hero__eyebrow').textContent).toBe('Сәлем, Жеңіс');
  });

  it('мұғалімге тек өз кестесі мен викторина', () => {
    mount('/my-schedule', { role: 'teacher', fullName: 'Ахметов Ерлан' });
    expect(labels()).toEqual(['Менің кестем', 'Викторина']);
    expect(host.querySelector('.js-hero h1').textContent).toBe('Менің кестем');
  });

  it('СТ сілтемесі query-мен болса да белсенді болады', () => {
    mount('/st-recordings', { role: 'curator', fullName: 'Хидирова Фатима', subject: 'ФИЗ', streamId: '01' });
    expect(host.querySelector('.js-nav a.is-on').textContent).toBe('СТ запись');
  });
});
