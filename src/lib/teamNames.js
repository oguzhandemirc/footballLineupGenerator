// Her hafta takımlara yeni isim: "zarla" önerilir, istenirse elle yazılır.
const FIRST = [
  'Yıldırım', 'Kara', 'Gece', 'Fırtına', 'Demir', 'Çelik', 'Ateş', 'Kuzey', 'Güney', 'Boz',
  'Deli', 'Uçan', 'Sessiz', 'Kızıl', 'Altın', 'Gümüş', 'Çılgın', 'Yorgun', 'Paslı', 'Efsane',
];
const SECOND = [
  'Kartallar', 'Aslanlar', 'Kurtlar', 'Boğalar', 'Şahinler', 'Panterler', 'Tayfa', 'Ekip',
  'Yıldızlar', 'Atmacalar', 'Kaplanlar', 'Dalgalar', 'Bekçiler', 'Korsanlar', 'Akıncılar',
  'Emektarlar', 'Topçular', 'Fırtınalar', 'Gölgeler', 'Jaguarlar',
];
const SOLO = [
  'Halı Saha Galaktikos', 'Kramponsuzlar', 'Pazar Sabahı FC', 'Ofsayt Bekçileri', 'Son Dakika',
  'Uzatmalar', 'Topu Taca Atanlar', 'Seksenlik Dedeler', 'Duvar Örenler', 'Rövanşçılar',
  'Ayakkabısız Brezilya', 'Kale Arkası', 'Korner Bayrakları', 'Çay Ocağı United',
];

export function randomTeamName(random = Math.random, avoid = []) {
  for (let i = 0; i < 20; i += 1) {
    const name =
      random() < 0.3
        ? SOLO[Math.floor(random() * SOLO.length)]
        : `${FIRST[Math.floor(random() * FIRST.length)]} ${SECOND[Math.floor(random() * SECOND.length)]}`;
    if (name.length <= 24 && !avoid.includes(name)) return name;
  }
  return 'Takım';
}

export function randomTeamNames(random = Math.random) {
  const a = randomTeamName(random);
  return [a, randomTeamName(random, [a])];
}
