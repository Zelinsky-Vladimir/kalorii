import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cleanEnv, parseAuthLink } from '../src/lib/authLink.ts';

test('ключи Supabase: невидимый BOM и пробелы по краям убираются', () => {
  assert.equal(cleanEnv('﻿sb_publishable_abc'), 'sb_publishable_abc');
  assert.equal(cleanEnv('﻿https://x.supabase.co\r\n'), 'https://x.supabase.co');
  assert.equal(cleanEnv('  key  '), 'key');
  assert.equal(cleanEnv(''), undefined);
  assert.equal(cleanEnv(undefined), undefined);
  // с таким значением fetch отказывается собирать заголовок apikey
  assert.ok(/^[\x20-\x7e]*$/.test(cleanEnv('﻿sb_publishable_abc')!));
});

test('ссылка kalorii://auth: код входа', () => {
  assert.deepEqual(parseAuthLink('kalorii://auth?code=8997b4be-5f62'), { code: '8997b4be-5f62' });
  assert.deepEqual(parseAuthLink('kalorii://auth/?code=abc'), { code: 'abc' }, 'Windows добавляет /');
  assert.deepEqual(parseAuthLink(' kalorii://auth?code=abc&sb_flow_id=x '), { code: 'abc' });
});

test('ссылка kalorii://auth: ошибка и чужие ссылки', () => {
  assert.deepEqual(parseAuthLink('kalorii://auth?error=access_denied&error_description=Denied'), { error: 'Denied' });
  assert.deepEqual(parseAuthLink('kalorii://auth?error=access_denied'), { error: 'access_denied' });
  assert.equal(parseAuthLink('kalorii://auth'), null);
  assert.equal(parseAuthLink('kalorii://other?code=abc'), null);
  assert.equal(parseAuthLink('https://auth?code=abc'), null);
  assert.equal(parseAuthLink('не ссылка'), null);
});
