import { expect, test } from '@playwright/test'
import { FIXED_NOW_ISO } from './fixed-now'

const fixedNow = new Date(FIXED_NOW_ISO)
const slotDayLabel = 'Пн, 21 дек'
const reservationInterval = '21 декабря 2026, 10:00–11:00 (Europe/Moscow)'
const conflictMessage = 'Это время уже занято. Выберите другое время.'

test('владелец создаёт тип встречи, гость записывается, устаревшая вкладка получает конфликт, а после отмены гость занимает освободившийся слот', async ({
  context,
  page: ownerPage,
}) => {
  await ownerPage.clock.setFixedTime(fixedNow)
  await ownerPage.goto('/owner')
  await expect(
    ownerPage.getByRole('heading', { name: 'Пока нет предстоящих встреч' }),
  ).toBeVisible()

  await ownerPage.getByLabel('id', { exact: true }).fill('consultation-60')
  await ownerPage.getByLabel('Название', { exact: true }).fill('Консультация')
  await ownerPage
    .getByLabel('Описание (необязательно)', { exact: true })
    .fill('Разбор задачи')
  await ownerPage.getByLabel('Длительность, минут', { exact: true }).fill('60')
  await ownerPage.getByRole('button', { name: 'Создать тип встречи' }).click()
  await expect(ownerPage.getByRole('status')).toHaveText('Тип встречи создан')

  const guestPage = await context.newPage()
  await guestPage.clock.setFixedTime(fixedNow)
  await guestPage.goto('/book')
  await guestPage.getByRole('link', { name: /Консультация/ }).click()
  await expect(guestPage).toHaveURL(/\/book\/consultation-60$/)
  await expect(guestPage.getByRole('heading', { name: 'Календарь' })).toBeVisible()
  const guestSlots = guestPage.getByRole('group', { name: 'Свободные слоты' })
  await expect(guestSlots.getByRole('button', { name: '10:00', exact: true })).toBeVisible()

  const stalePage = await context.newPage()
  await stalePage.clock.setFixedTime(fixedNow)
  await stalePage.goto('/book')
  await stalePage.getByRole('link', { name: /Консультация/ }).click()
  await expect(stalePage).toHaveURL(/\/book\/consultation-60$/)
  await stalePage.getByRole('button', { name: slotDayLabel, exact: true }).click()
  const staleSlots = stalePage.getByRole('group', { name: 'Свободные слоты' })
  await staleSlots.getByRole('button', { name: '10:00', exact: true }).click()
  const staleName = stalePage.getByLabel('Имя', { exact: true })
  const staleEmail = stalePage.getByLabel('Email', { exact: true })
  const staleComment = stalePage.getByLabel('Комментарий', { exact: true })
  await staleName.fill('Борис Смирнов')
  await staleEmail.fill('boris@example.com')
  await staleComment.fill('Хочу обсудить проект')

  await guestPage.getByRole('button', { name: slotDayLabel, exact: true }).click()
  await guestSlots.getByRole('button', { name: '10:00', exact: true }).click()
  await guestPage.getByLabel('Имя', { exact: true }).fill('Анна Петрова')
  await guestPage.getByLabel('Email', { exact: true }).fill('anna@example.com')
  await guestPage
    .getByLabel('Комментарий', { exact: true })
    .fill('Нужно обсудить сроки проекта')
  await guestPage.getByRole('button', { name: 'Записаться' }).click()

  await expect(guestPage.getByRole('heading', { name: 'Вы записаны' })).toBeVisible()
  await expect(guestPage).toHaveURL(/\/book\/consultation-60$/)
  await expect(guestPage.getByText('Консультация', { exact: true })).toBeVisible()
  await expect(guestPage.getByText(reservationInterval, { exact: true })).toBeVisible()
  await expect(guestPage.getByText('Анна Петрова', { exact: true })).toBeVisible()
  await expect(guestPage.getByText('anna@example.com', { exact: true })).toBeVisible()
  await expect(
    guestPage.getByText('Нужно обсудить сроки проекта', { exact: true }),
  ).toBeVisible()

  await ownerPage.clock.setFixedTime(fixedNow)
  await ownerPage.goto('/owner')
  await expect(
    ownerPage.getByRole('heading', { name: 'Предстоящие встречи' }),
  ).toBeVisible()
  const reservationItem = ownerPage
    .getByRole('listitem')
    .filter({ hasText: 'Консультация (consultation-60)' })
  await expect(reservationItem).toBeVisible()
  await expect(
    reservationItem.getByText('Консультация (consultation-60)', { exact: true }),
  ).toBeVisible()
  await expect(reservationItem.getByText(reservationInterval, { exact: true })).toBeVisible()
  await expect(reservationItem.getByRole('heading', { name: 'Данные Гостя' })).toBeVisible()
  await expect(reservationItem.getByText('Анна Петрова', { exact: true })).toBeVisible()
  await expect(reservationItem.getByText('anna@example.com', { exact: true })).toBeVisible()
  await expect(
    reservationItem.getByText('Нужно обсудить сроки проекта', { exact: true }),
  ).toBeVisible()

  await expect(staleSlots.getByRole('button', { name: '10:00', exact: true })).toBeVisible()
  await expect(staleName).toHaveValue('Борис Смирнов')
  await expect(staleEmail).toHaveValue('boris@example.com')
  await expect(staleComment).toHaveValue('Хочу обсудить проект')
  await stalePage.getByRole('button', { name: 'Записаться' }).click()

  await expect(stalePage.getByRole('alert')).toHaveText(conflictMessage)
  await expect(staleName).toHaveValue('Борис Смирнов')
  await expect(staleEmail).toHaveValue('boris@example.com')
  await expect(staleComment).toHaveValue('Хочу обсудить проект')
  await expect(staleSlots.getByRole('button', { name: '10:00', exact: true })).toHaveCount(0)
  await expect(staleSlots.getByRole('button', { name: '11:00', exact: true })).toBeVisible()
  await expect(stalePage.getByRole('button', { name: 'Записаться' })).toBeEnabled()

  await reservationItem.getByRole('button', { name: 'Отменить встречу' }).click()
  await expect(reservationItem.getByRole('button', { name: 'Да, отменить' })).toBeVisible()
  await expect(reservationItem.getByRole('button', { name: 'Нет' })).toBeVisible()
  await reservationItem.getByRole('button', { name: 'Да, отменить' }).click()

  await expect(reservationItem).toHaveCount(0)
  await expect(
    ownerPage.getByRole('heading', { name: 'Пока нет предстоящих встреч' }),
  ).toBeVisible()

  await guestPage.getByRole('link', { name: 'Записаться ещё раз' }).click()
  await expect(guestPage).toHaveURL(/\/book$/)
  await guestPage.getByRole('link', { name: /Консультация/ }).click()
  await expect(guestPage).toHaveURL(/\/book\/consultation-60$/)
  await expect(guestPage.getByRole('heading', { name: 'Календарь' })).toBeVisible()
  await guestPage.getByRole('button', { name: slotDayLabel, exact: true }).click()
  const rebookingSlots = guestPage.getByRole('group', { name: 'Свободные слоты' })
  const freedSlot = rebookingSlots.getByRole('button', { name: '10:00', exact: true })
  await expect(freedSlot).toBeVisible()
  await freedSlot.click()
  await guestPage.getByLabel('Имя', { exact: true }).fill('Мария Иванова')
  await guestPage.getByLabel('Email', { exact: true }).fill('maria@example.com')
  await guestPage
    .getByLabel('Комментарий', { exact: true })
    .fill('Перенесла встречу на освободившееся время')
  await guestPage.getByRole('button', { name: 'Записаться' }).click()

  await expect(guestPage.getByRole('heading', { name: 'Вы записаны' })).toBeVisible()
  await expect(guestPage).toHaveURL(/\/book\/consultation-60$/)
  await expect(guestPage.getByText('Консультация', { exact: true })).toBeVisible()
  await expect(guestPage.getByText(reservationInterval, { exact: true })).toBeVisible()
  await expect(guestPage.getByText('Мария Иванова', { exact: true })).toBeVisible()
  await expect(guestPage.getByText('maria@example.com', { exact: true })).toBeVisible()
  await expect(
    guestPage.getByText('Перенесла встречу на освободившееся время', { exact: true }),
  ).toBeVisible()
})
