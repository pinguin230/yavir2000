import type { DrizzleDb } from './client.js';
import { AccessRepository } from '../repositories/access-repository.js';
import { MapRepository } from '../repositories/map-repository.js';
import { createDatabase } from './client.js';
import 'dotenv/config';

export async function seedDemoDataIfEmpty(db: DrizzleDb): Promise<boolean> {
  const mapRepo = new MapRepository(db);
  const existing = await mapRepo.listPoints();
  if (existing.length > 0) {
    return false;
  }

  const accessRepo = new AccessRepository(db);
  await accessRepo.addUser({
    email: 'admin@security.ua',
    displayName: 'Олександр Коваль (Головний інженер)',
    role: 'admin',
  });
  await accessRepo.addUser({
    email: 'engineer@security.ua',
    displayName: 'Тарас Мельник (Інженер ТО)',
    role: 'member',
  });
  await accessRepo.addUser({
    email: 'dispatcher@security.ua',
    displayName: 'Ірина Савченко (Диспетчер ПЦС)',
    role: 'member',
  });

  const nowMonth = new Date().toISOString().slice(0, 7);
  const prevDate = new Date();
  prevDate.setMonth(prevDate.getMonth() - 1);
  const prevMonth = prevDate.toISOString().slice(0, 7);

  // 1. Київ
  const kyivHub = await mapRepo.createPoint({
    title: 'БЦ «Парус» — Центральний вузол СКУД',
    region: 'м. Київ',
    address: 'вул. Мечникова, 2, Київ',
    latitude: 50.4378,
    longitude: 30.5267,
    description: 'Ajax Fibra + 24 IP-камери Hikvision, резервне живлення LiFePO4 48V.',
    createdByEmail: 'admin@security.ua',
    createdByName: 'Олександр Коваль (Головний інженер)',
  });

  const kyivEvt = await mapRepo.createEvent(kyivHub.id, {
    title: 'Планове ТО пожежно-охоронної сигналізації та СКУД',
    serviceMonth: nowMonth,
    scheduledDate: `${nowMonth}-15`,
    status: 'completed',
    performedByEmail: 'engineer@security.ua',
    performedByName: 'Тарас Мельник (Інженер ТО)',
    notes: 'Перевірено всі шлейфи, тест тривожної кнопки з ПЦС — 0.9с. Зауважень немає.',
    createdByEmail: 'dispatcher@security.ua',
  });
  void kyivEvt;

  await mapRepo.addComment(kyivHub.id, {
    content: 'Охорона на ресепшені просила попереджати за 30 хв до візиту техніка.',
    authorEmail: 'dispatcher@security.ua',
    authorName: 'Ірина Савченко (Диспетчер ПЦС)',
  });

  // 2. Львів
  const lvivWarehouse = await mapRepo.createPoint({
    title: 'Логістичний термінал «Львів-Захід»',
    region: 'Львівська',
    address: 'вул. Городоцька, 355, Львів',
    latitude: 49.8245,
    longitude: 23.9362,
    description: 'Периметральні ІЧ-бар’єри, 16 купольних камер, ППК Оріон NOVA.',
    createdByEmail: 'admin@security.ua',
    createdByName: 'Олександр Коваль (Головний інженер)',
  });

  await mapRepo.createEvent(lvivWarehouse.id, {
    title: 'Калібрування периметральних датчиків та заміна АКБ №2',
    serviceMonth: nowMonth,
    scheduledDate: `${nowMonth}-22`,
    status: 'planned',
    notes: 'Взяти 2 акумулятори 12V 18Ah та драбину 4м для сектору B.',
    createdByEmail: 'dispatcher@security.ua',
  });

  await mapRepo.createEvent(lvivWarehouse.id, {
    title: 'Осіння ревізія зовнішніх камер',
    serviceMonth: prevMonth,
    scheduledDate: `${prevMonth}-18`,
    status: 'completed',
    performedByEmail: 'admin@security.ua',
    performedByName: 'Олександр Коваль (Головний інженер)',
    notes: 'Очищено оптику 16 камер, оновлено прошивку NVR.',
    createdByEmail: 'admin@security.ua',
  });

  await mapRepo.addComment(lvivWarehouse.id, {
    content: 'На КПП-2 змінився старший зміни, перепустка оформлюється за посвідченням компанії.',
    authorEmail: 'engineer@security.ua',
    authorName: 'Тарас Мельник (Інженер ТО)',
  });

  // 3. Дніпро
  const dniproBank = await mapRepo.createPoint({
    title: 'Відділення банку «Дніпро-Центр»',
    region: 'Дніпропетровська',
    address: 'просп. Дмитра Яворницького, 50, Дніпро',
    latitude: 48.4647,
    longitude: 35.0462,
    description: 'Сейфова кімната, вібродатчики, дві незалежні лінії зв’язку (GSM + Ethernet).',
    createdByEmail: 'dispatcher@security.ua',
    createdByName: 'Ірина Савченко (Диспетчер ПЦС)',
  });

  await mapRepo.createEvent(dniproBank.id, {
    title: 'Перевірка сейфових вібродатчиків та резервного GSM-каналу',
    serviceMonth: nowMonth,
    scheduledDate: `${nowMonth}-10`,
    status: 'completed',
    performedByEmail: 'engineer@security.ua',
    performedByName: 'Тарас Мельник (Інженер ТО)',
    notes: 'Основний та резервний канали працюють стабільно, рівень сигналу LTE -71 dBm.',
    createdByEmail: 'dispatcher@security.ua',
  });

  // 4. Одеса
  const odesaPort = await mapRepo.createPoint({
    title: 'Складський комплекс «Одеса-Південь»',
    region: 'Одеська',
    address: 'Київське шосе, 19, Одеса',
    latitude: 46.5192,
    longitude: 30.6785,
    description: 'Тепловізійний контроль периметра + пульт швидкого реагування.',
    createdByEmail: 'admin@security.ua',
    createdByName: 'Олександр Коваль (Головний інженер)',
  });

  await mapRepo.createEvent(odesaPort.id, {
    title: 'Плановий огляд шафи живлення та герметизації коробок',
    serviceMonth: nowMonth,
    scheduledDate: `${nowMonth}-26`,
    status: 'planned',
    notes: 'Перевірити стан ущільнювачів після штормових опадів.',
    createdByEmail: 'admin@security.ua',
  });

  // 5. Вінниця
  const vinnytsiaRetail = await mapRepo.createPoint({
    title: 'Мережевий маркет «Вінниця-Поділля»',
    region: 'Вінницька',
    address: 'вул. Зодчих, 2, Вінниця',
    latitude: 49.2225,
    longitude: 28.4412,
    description: 'Тривожні кнопки касової зони (4 шт.) + нічний контур охорони.',
    createdByEmail: 'dispatcher@security.ua',
    createdByName: 'Ірина Савченко (Диспетчер ПЦС)',
  });

  await mapRepo.createEvent(vinnytsiaRetail.id, {
    title: 'Тестування радіобрелоків тривожної сигналізації',
    serviceMonth: nowMonth,
    scheduledDate: `${nowMonth}-12`,
    status: 'completed',
    performedByEmail: 'admin@security.ua',
    performedByName: 'Олександр Коваль (Головний інженер)',
    notes: 'Замінено батарею CR2032 у брелоку каси №3.',
    createdByEmail: 'dispatcher@security.ua',
  });

  return true;
}

// CLI execution when invoked directly via `pnpm db:seed`
const isDirectRun =
  process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('src/server/db/seed.ts');

if (isDirectRun) {
  const handle = await createDatabase();
  const seeded = await seedDemoDataIfEmpty(handle.db);
  console.log(
    seeded
      ? 'Демо-дані охоронного підприємства успішно додано до БД.'
      : 'База вже містить об’єкти — сідінг пропущено.',
  );
  await handle.close();
}
