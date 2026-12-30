import { expect, test, vi } from 'vitest'
import { DEV_EMAIL, trialAuth } from './trialAuth'

test('체험용: 이메일과 이름만 저장하고 비밀번호는 남기지 않는다', async () => {
  await trialAuth.signup({ email: ' New@Example.com ', name: '구름', password: 'secret-pass-123' })
  expect(await trialAuth.current()).toEqual({ email: 'new@example.com', name: '구름' })
  expect(JSON.stringify({ ...localStorage })).not.toContain('secret-pass')
  await expect(trialAuth.signup({ email: 'new@example.com', name: 'x', password: 'x' })).rejects.toMatchObject({ status: 409 })
  await trialAuth.logout()
  expect(await trialAuth.current()).toBeNull()
  await expect(trialAuth.login('nobody@b.kr', 'x')).rejects.toMatchObject({ status: 401 })
  await trialAuth.login('NEW@example.com', 'x')
  await trialAuth.rename('먹구름')
  expect((await trialAuth.current())?.name).toBe('먹구름')
  await trialAuth.withdraw()
  expect(localStorage.getItem('mukgoorm.trial.accounts')).toBe('[]')
})

test('체험용: 저장소 값이 깨져 있으면 로그인하지 않은 것으로 본다', async () => {
  vi.spyOn(console, 'error').mockImplementation(() => {})
  localStorage.setItem('mukgoorm.trial.accounts', '{broken')
  localStorage.setItem('mukgoorm.trial.session', '[1]')
  expect(await trialAuth.current()).toBeNull()
})

test('체험용: 개발용 계정은 가입하지 않아도 들어가고, 바꾼 이름이 남는다', async () => {
  expect(await trialAuth.login(DEV_EMAIL, '1234')).toEqual({ email: DEV_EMAIL, name: '개발자' })
  await trialAuth.rename('먹구름')
  await trialAuth.logout()
  expect((await trialAuth.login(DEV_EMAIL, '1234')).name).toBe('먹구름')
})
