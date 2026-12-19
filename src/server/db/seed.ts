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
    displayName: 'Олександр Коваль — Керівник служби ТО',
    role: 'admin',
  });
  await accessRepo.addUser({
    email: 'engineer@security.ua',
    displayName: 'Тарас Мельник — Інженер ПЦС',
    role: 'member',
  });
  await accessRepo.addUser({
    email: 'dispatcher@security.ua',
    displayName: 'Ірина Савченко — Черговий оператор ПЦС',
    role: 'member',
  });

  const nowMonth = new Date().toISOString().slice(0, 7);
  const prevDate = new Date();
  prevDate.setMonth(prevDate.getMonth() - 1);
  const prevMonth = prevDate.toISOString().slice(0, 7);

  // 1. Полтава (базовий регіон Явір-2000)
  const poltavaHub = await mapRepo.createPoint({
    title: 'ПЦС «Полтава-Центр» — Вузловий об’єкт №104',
    region: 'Полтавська',
    address: 'вул. Соборності, 46, Полтава',
    latitude: 49.5895,
    longitude: 34.5512,
    description: 'ППК Yavir Hub + пожежне спостерігання 24/7, 18 IP-камер, резерв LiFePO4 24V.',
    assignedToEmail: 'engineer@security.ua',
    assignedToName: 'Тарас Мельник — Інженер ПЦС',
    createdByEmail: 'admin@security.ua',
    createdByName: 'Олександр Коваль',
  });

  await mapRepo.createEvent(poltavaHub.id, {
    title: 'Регламентне ТО пожежної та охоронної сигналізації',
    serviceMonth: nowMonth,
    scheduledDate: `${nowMonth}-09`,
    status: 'completed',
    performedByEmail: 'engineer@security.ua',
    performedByName: 'Тарас Мельник',
    notes: 'Перевірено передачу тривоги на ПЦС (0.8 с), протестовано димові сповіщувачі 2-го поверху.',
    createdByEmail: 'dispatcher@security.ua',
  });

  await mapRepo.addComment(poltavaHub.id, {
    content: 'Ключі від серверної шафи знаходяться у старшого охоронця зміни (пост №1).',
    authorEmail: 'engineer@security.ua',
    authorName: 'Тарас Мельник',
  });

  // 2. Київ
  const kyivHub = await mapRepo.createPoint({
    title: 'БЦ «Парус» — Пультова охорона та СКУД',
    region: 'м. Київ',
    address: 'вул. Мечникова, 2, Київ',
    latitude: 50.4378,
    longitude: 30.5267,
    description: 'Комплект SICH + Ajax Fibra, 24 камери відеоспостереження, тривожна кнопка ГШР.',
    assignedToEmail: 'engineer@security.ua',
    assignedToName: 'Тарас Мельник — Інженер ПЦС',
    createdByEmail: 'admin@security.ua',
    createdByName: 'Олександр Коваль',
  });

  await mapRepo.createEvent(kyivHub.id, {
    title: 'Планове ТО СКУД турнікетів та тривожних кнопок',
    serviceMonth: nowMonth,
    scheduledDate: `${nowMonth}-15`,
    status: 'completed',
    performedByEmail: 'engineer@security.ua',
    performedByName: 'Тарас Мельник',
    notes: 'Проведено діагностику лінії Fibra та АКБ 18Ah. Напруга під навантаженням 12.6V.',
    createdByEmail: 'dispatcher@security.ua',
  });

  await mapRepo.addComment(kyivHub.id, {
    content: 'Адміністрація БЦ просить оформлювати заявку на заїзд сервісного авто за 30 хв.',
    authorEmail: 'dispatcher@security.ua',
    authorName: 'Ірина Савченко',
  });

  // 3. Львів
  const lvivWarehouse = await mapRepo.createPoint({
    title: 'Логістичний термінал «Львів-Захід»',
    region: 'Львівська',
    address: 'вул. Городоцька, 355, Львів',
    latitude: 49.8245,
    longitude: 23.9362,
    description: 'Периметральні ІЧ-бар’єри, 16 купольних камер, ППК Оріон NOVA.',
    assignedToEmail: 'engineer@security.ua',
    assignedToName: 'Тарас Мельник — Інженер ПЦС',
    createdByEmail: 'admin@security.ua',
    createdByName: 'Олександр Коваль',
  });

  await mapRepo.createEvent(lvivWarehouse.id, {
    title: 'Калібрування периметральних датчиків та заміна АКБ №2',
    serviceMonth: nowMonth,
    scheduledDate: `${nowMonth}-23`,
    status: 'planned',
    notes: 'Взяти 2 акумулятори 12V 18Ah та драбину 4м для сектору B.',
    createdByEmail: 'dispatcher@security.ua',
  });

  await mapRepo.createEvent(lvivWarehouse.id, {
    title: 'Осіння ревізія зовнішніх камер відеоспостереження',
    serviceMonth: prevMonth,
    scheduledDate: `${prevMonth}-18`,
    status: 'completed',
    performedByEmail: 'admin@security.ua',
    performedByName: 'Олександр Коваль',
    notes: 'Очищено оптику 16 камер, перевірено глибину архіву NVR (30 діб).',
    createdByEmail: 'admin@security.ua',
  });

  // 4. Дніпро
  const dniproBank = await mapRepo.createPoint({
    title: 'Банківське відділення «Дніпро-Центр»',
    region: 'Дніпропетровська',
    address: 'просп. Дмитра Яворницького, 50, Дніпро',
    latitude: 48.4647,
    longitude: 35.0462,
    description: 'Сейфова кімната, вібродатчики, дві незалежні лінії зв’язку ПЦС (GSM + Ethernet).',
    assignedToEmail: 'admin@security.ua',
    assignedToName: 'Олександр Коваль — Керівник служби ТО',
    createdByEmail: 'dispatcher@security.ua',
    createdByName: 'Ірина Савченко',
  });

  await mapRepo.createEvent(dniproBank.id, {
    title: 'Перевірка сейфових вібродатчиків та резервного GSM-каналу',
    serviceMonth: nowMonth,
    scheduledDate: `${nowMonth}-11`,
    status: 'completed',
    performedByEmail: 'engineer@security.ua',
    performedByName: 'Тарас Мельник',
    notes: 'Основний та резервний канали працюють стабільно, рівень сигналу LTE -71 dBm.',
    createdByEmail: 'dispatcher@security.ua',
  });

  // 5. Одеса
  const odesaPort = await mapRepo.createPoint({
    title: 'Складський комплекс «Одеса-Південь»',
    region: 'Одеська',
    address: 'Київське шосе, 19, Одеса',
    latitude: 46.5192,
    longitude: 30.6785,
    description: 'Тепловізійний контроль периметра + виїзд ГШР «Явір-2000».',
    createdByEmail: 'admin@security.ua',
    createdByName: 'Олександр Коваль',
  });

  await mapRepo.createEvent(odesaPort.id, {
    title: 'Плановий огляд шафи живлення та герметизації коробок',
    serviceMonth: nowMonth,
    scheduledDate: `${nowMonth}-26`,
    status: 'planned',
    notes: 'Перевірити стан ущільнювачів після зимових опадів.',
    createdByEmail: 'admin@security.ua',
  });

  return true;
}

const isDirectRun =
  process.argv[1] && process.argv[1].replace(/\\/g, '/').endsWith('src/server/db/seed.ts');

if (isDirectRun) {
  const handle = await createDatabase();
  const seeded = await seedDemoDataIfEmpty(handle.db);
  console.log(
    seeded
      ? 'Демо-дані «Явір-2000» успішно додано до БД.'
      : 'База вже містить об’єкти — сідінг пропущено.',
  );
  await handle.close();
}
