export const AKADEMIS_UMUM_PRESETS = [
  { label: 'Pemahaman baik', text: 'Siswa mampu memahami materi dengan baik dan dapat mengikuti alur pembelajaran dengan lancar.' },
  { label: 'Cepat memahami', text: 'Siswa cepat menangkap penjelasan dan mampu menerapkan konsep dalam latihan.' },
  { label: 'Perlu penguatan', text: 'Siswa masih membutuhkan penguatan materi agar pemahamannya lebih matang.' },
  { label: 'Perlu latihan rutin', text: 'Siswa perlu latihan rutin untuk meningkatkan ketepatan dan kepercayaan diri.' },
  { label: 'Mulai berkembang', text: 'Siswa menunjukkan perkembangan positif dalam memahami materi yang dipelajari.' },
  { label: 'Target tercapai', text: 'Target pembelajaran hari ini tercapai dengan baik.' },
  { label: 'Target belum tuntas', text: 'Target pembelajaran belum sepenuhnya tuntas dan perlu dilanjutkan pada pertemuan berikutnya.' },
  { label: 'Mampu menjawab', text: 'Siswa mampu menjawab pertanyaan dengan cukup baik setelah diberikan arahan.' },
  { label: 'Kesulitan konsep', text: 'Siswa masih mengalami kesulitan pada konsep utama dan perlu pendampingan lanjutan.' },
  { label: 'Mandiri mengerjakan', text: 'Siswa mulai mampu mengerjakan tugas secara mandiri dengan sedikit arahan.' },
  { label: 'Butuh bimbingan', text: 'Siswa masih membutuhkan bimbingan dalam menyelesaikan latihan atau memahami instruksi.' },
  { label: 'Tugas selesai', text: 'Siswa mampu menyelesaikan tugas yang diberikan pada sesi pembelajaran ini.' },
  { label: 'Tugas belum selesai', text: 'Tugas belum selesai dan disarankan untuk dilanjutkan sebagai latihan tambahan.' },
  { label: 'Kemajuan stabil', text: 'Kemajuan belajar siswa cukup stabil dan perlu dipertahankan.' },
  { label: 'Review materi', text: 'Materi hari ini sebaiknya direview kembali agar pemahaman lebih kuat.' },
];

export const SIKAP_PRESETS = [
  { label: 'Fokus baik', text: 'Siswa fokus mengikuti pembelajaran dan mampu menyimak instruksi dengan baik.' },
  { label: 'Aktif bertanya', text: 'Siswa aktif bertanya dan menunjukkan rasa ingin tahu selama pembelajaran.' },
  { label: 'Responsif', text: 'Siswa merespons pertanyaan dan instruksi pengajar dengan baik.' },
  { label: 'Percaya diri', text: 'Siswa mulai menunjukkan kepercayaan diri dalam menjawab dan mengerjakan tugas.' },
  { label: 'Kooperatif', text: 'Siswa kooperatif selama sesi belajar dan mengikuti arahan dengan baik.' },
  { label: 'Sikap sopan', text: 'Siswa menunjukkan sikap sopan, menghargai pengajar, dan menjaga etika belajar.' },
  { label: 'Semangat belajar', text: 'Siswa menunjukkan semangat belajar yang baik selama sesi pembelajaran.' },
  { label: 'Kurang fokus', text: 'Siswa beberapa kali kurang fokus dan perlu diarahkan kembali selama pembelajaran.' },
  { label: 'Mudah terdistraksi', text: 'Siswa mudah terdistraksi sehingga perlu pendampingan agar tetap fokus.' },
  { label: 'Perlu motivasi', text: 'Siswa membutuhkan motivasi tambahan agar lebih percaya diri dan aktif belajar.' },
  { label: 'Terburu-buru', text: 'Siswa cenderung terburu-buru saat mengerjakan latihan sehingga perlu lebih teliti.' },
  { label: 'Perlu ketelitian', text: 'Siswa perlu meningkatkan ketelitian dalam membaca soal dan menjawab pertanyaan.' },
  { label: 'Mulai mandiri', text: 'Siswa mulai menunjukkan kemandirian dalam mengikuti kegiatan belajar.' },
  { label: 'Komunikasi baik', text: 'Siswa mampu berkomunikasi dengan baik selama proses pembelajaran.' },
  { label: 'Mood kurang stabil', text: 'Mood belajar siswa kurang stabil sehingga perlu pendekatan yang lebih sabar dan bertahap.' },
];

export const SUBJECT_PRESET_GROUPS = {
  'Bahasa Indonesia': {
    title: 'Bahasa Indonesia',
    presets: [
      { label: 'Membaca lancar', text: 'Siswa mampu membaca teks dengan cukup lancar dan memahami isi bacaan.' },
      { label: 'Perlu latihan membaca', text: 'Siswa perlu latihan membaca lebih rutin untuk meningkatkan kelancaran dan pemahaman.' },
      { label: 'Pemahaman bacaan baik', text: 'Siswa mampu memahami isi bacaan dan menjawab pertanyaan berdasarkan teks.' },
      { label: 'Perlu kosakata', text: 'Siswa perlu menambah kosakata agar lebih mudah memahami teks dan menyusun kalimat.' },
      { label: 'Menulis baik', text: 'Siswa mampu menulis kalimat dengan struktur yang cukup baik.' },
      { label: 'Perlu ejaan', text: 'Siswa perlu memperhatikan penggunaan ejaan, tanda baca, dan huruf kapital.' },
      { label: 'Cerita runtut', text: 'Siswa mampu menyampaikan atau menulis cerita dengan alur yang cukup runtut.' },
      { label: 'Ide berkembang', text: 'Siswa mulai mampu mengembangkan ide dalam tulisan atau diskusi.' },
    ],
  },
  Matematika: {
    title: 'Matematika',
    presets: [
      { label: 'Konsep paham', text: 'Siswa memahami konsep matematika yang dipelajari hari ini dengan baik.' },
      { label: 'Hitungan tepat', text: 'Siswa mampu menyelesaikan perhitungan dengan cukup tepat.' },
      { label: 'Perlu latihan hitung', text: 'Siswa perlu latihan perhitungan dasar agar lebih cepat dan akurat.' },
      { label: 'Kurang teliti hitung', text: 'Siswa perlu meningkatkan ketelitian karena masih terdapat kesalahan dalam perhitungan.' },
      { label: 'Paham langkah', text: 'Siswa mampu mengikuti langkah penyelesaian soal dengan baik.' },
      { label: 'Perlu pahami soal', text: 'Siswa perlu berlatih memahami maksud soal sebelum menentukan cara penyelesaian.' },
      { label: 'Problem solving baik', text: 'Siswa mampu menyelesaikan soal pemecahan masalah dengan arahan minimal.' },
      { label: 'Butuh penguatan konsep', text: 'Konsep matematika masih perlu diperkuat sebelum masuk ke materi berikutnya.' },
    ],
  },
  'Bahasa Inggris': {
    title: 'Bahasa Inggris',
    presets: [
      { label: 'Vocabulary baik', text: 'Siswa mampu memahami dan menggunakan kosakata yang dipelajari dengan baik.' },
      { label: 'Perlu vocabulary', text: 'Siswa perlu memperbanyak kosakata agar lebih percaya diri dalam Bahasa Inggris.' },
      { label: 'Pronunciation baik', text: 'Pengucapan siswa cukup baik dan mulai lebih jelas saat membaca atau berbicara.' },
      { label: 'Perlu pronunciation', text: 'Siswa perlu latihan pengucapan agar lebih tepat dan percaya diri.' },
      { label: 'Grammar paham', text: 'Siswa mulai memahami pola grammar yang dipelajari hari ini.' },
      { label: 'Grammar perlu latihan', text: 'Siswa masih perlu latihan grammar agar mampu menggunakan pola kalimat dengan tepat.' },
      { label: 'Reading baik', text: 'Siswa mampu membaca teks Bahasa Inggris dan memahami makna umum bacaan.' },
      { label: 'Speaking berkembang', text: 'Kemampuan speaking siswa mulai berkembang, meskipun masih perlu dorongan untuk lebih aktif.' },
    ],
  },
  IPA: {
    title: 'IPA / Science',
    presets: [
      { label: 'Konsep IPA paham', text: 'Siswa mampu memahami konsep IPA yang dipelajari dengan baik.' },
      { label: 'Aktif mengamati', text: 'Siswa aktif mengamati dan merespons pembahasan selama kegiatan belajar.' },
      { label: 'Berpikir kritis', text: 'Siswa mulai menunjukkan kemampuan berpikir kritis melalui pertanyaan dan jawaban.' },
      { label: 'Perlu contoh konkret', text: 'Siswa membutuhkan contoh konkret agar lebih mudah memahami konsep IPA.' },
      { label: 'Eksperimen baik', text: 'Siswa mengikuti kegiatan eksperimen atau praktik dengan baik dan tertib.' },
      { label: 'Perlu review istilah', text: 'Siswa perlu mengulang istilah-istilah penting agar lebih memahami materi.' },
      { label: 'Hubungkan konsep', text: 'Siswa mulai mampu menghubungkan konsep IPA dengan contoh dalam kehidupan sehari-hari.' },
      { label: 'Materi perlu diulang', text: 'Materi IPA hari ini perlu diulang agar pemahaman siswa lebih kuat.' },
    ],
  },
  IPS: {
    title: 'IPS / Social Studies',
    presets: [
      { label: 'Materi IPS paham', text: 'Siswa mampu memahami materi IPS yang dibahas hari ini.' },
      { label: 'Diskusi aktif', text: 'Siswa aktif berdiskusi dan mampu menyampaikan pendapat dengan baik.' },
      { label: 'Perlu pemahaman konteks', text: 'Siswa perlu dibantu memahami konteks peristiwa atau konsep sosial yang dipelajari.' },
      { label: 'Mampu menjelaskan', text: 'Siswa mampu menjelaskan kembali materi dengan bahasa sendiri.' },
      { label: 'Perlu hafalan ringan', text: 'Siswa perlu mengulang beberapa istilah atau informasi penting agar lebih ingat.' },
      { label: 'Analisis berkembang', text: 'Kemampuan analisis siswa mulai berkembang dalam memahami hubungan sebab-akibat.' },
      { label: 'Contoh kehidupan baik', text: 'Siswa mampu mengaitkan materi IPS dengan contoh dalam kehidupan sehari-hari.' },
      { label: 'Perlu review materi', text: 'Materi IPS perlu direview kembali agar pemahaman lebih menyeluruh.' },
    ],
  },
  Karakter: {
    title: 'PPKn / Karakter',
    presets: [
      { label: 'Nilai karakter baik', text: 'Siswa mampu memahami nilai karakter yang dibahas dan memberi contoh sederhana.' },
      { label: 'Sikap tanggung jawab', text: 'Siswa menunjukkan sikap tanggung jawab dalam mengikuti kegiatan belajar.' },
      { label: 'Perlu disiplin', text: 'Siswa perlu meningkatkan kedisiplinan selama proses pembelajaran.' },
      { label: 'Menghargai pendapat', text: 'Siswa mampu menghargai pendapat orang lain selama diskusi.' },
      { label: 'Pemahaman aturan baik', text: 'Siswa memahami pentingnya aturan dan sikap tertib dalam kehidupan sehari-hari.' },
      { label: 'Perlu contoh nyata', text: 'Siswa membutuhkan contoh nyata agar lebih memahami nilai atau konsep yang dibahas.' },
      { label: 'Refleksi baik', text: 'Siswa mampu merefleksikan sikap atau perilaku yang sesuai dengan materi.' },
      { label: 'Partisipasi baik', text: 'Siswa berpartisipasi dengan baik dalam diskusi nilai dan karakter.' },
    ],
  },
  Seni: {
    title: 'Seni / Kreativitas',
    presets: [
      { label: 'Kreatif', text: 'Siswa menunjukkan kreativitas yang baik dalam menyelesaikan aktivitas.' },
      { label: 'Ide menarik', text: 'Siswa mampu menuangkan ide yang menarik dalam karya atau tugas.' },
      { label: 'Perlu eksplorasi', text: 'Siswa perlu lebih berani mengeksplorasi ide, warna, bentuk, atau teknik.' },
      { label: 'Rapi', text: 'Hasil kerja siswa cukup rapi dan menunjukkan usaha yang baik.' },
      { label: 'Perlu kerapian', text: 'Siswa perlu meningkatkan kerapian dan ketelitian dalam menghasilkan karya.' },
      { label: 'Percaya diri berkarya', text: 'Siswa mulai percaya diri dalam menampilkan atau menjelaskan hasil karyanya.' },
      { label: 'Mengikuti instruksi', text: 'Siswa mampu mengikuti instruksi kegiatan seni dengan baik.' },
      { label: 'Proses baik', text: 'Siswa menunjukkan proses kerja yang baik, meskipun hasil masih dapat dikembangkan.' },
    ],
  },
  Calistung: {
    title: 'Calistung / Anak Usia Dini',
    presets: [
      { label: 'Mengenal huruf', text: 'Siswa mulai mampu mengenal huruf dengan lebih baik.' },
      { label: 'Perlu latihan huruf', text: 'Siswa perlu latihan mengenal dan membedakan huruf secara rutin.' },
      { label: 'Membaca suku kata', text: 'Siswa mulai mampu membaca suku kata sederhana.' },
      { label: 'Menulis berkembang', text: 'Kemampuan menulis siswa mulai berkembang dan perlu terus dilatih.' },
      { label: 'Mengenal angka', text: 'Siswa mampu mengenal angka yang dipelajari hari ini.' },
      { label: 'Berhitung dasar', text: 'Siswa mulai mampu melakukan berhitung dasar dengan bantuan.' },
      { label: 'Motorik baik', text: 'Koordinasi motorik halus siswa cukup baik dalam kegiatan menulis atau mewarnai.' },
      { label: 'Perlu fokus pendek', text: 'Siswa perlu kegiatan belajar dengan durasi pendek dan variasi aktivitas agar tetap fokus.' },
    ],
  },
};

export const SUBJECT_PRESET_ALIASES = {
  'English Club': 'Bahasa Inggris',
  IPAS: 'IPA',
  IPAT: 'IPA',
  Biologi: 'IPA',
  Fisika: 'IPA',
  Kimia: 'IPA',
  IPST: 'IPS',
  Sejarah: 'IPS',
  Sosiologi: 'IPS',
  Ekonomi: 'IPS',
  PKN: 'Karakter',
  'Budi Pekerti': 'Karakter',
  ART: 'Seni',
  PAE: 'Calistung',
};

export function getAcademicPresetGroups(mapel) {
  const key = SUBJECT_PRESET_ALIASES[mapel] || mapel;
  const groups = [];
  if (SUBJECT_PRESET_GROUPS[key]) groups.push(SUBJECT_PRESET_GROUPS[key]);
  groups.push({ title: 'Akademis Umum', presets: AKADEMIS_UMUM_PRESETS });
  return groups;
}

export function flattenPresetGroups(groups) {
  const seen = new Set();
  return groups.flatMap((group) => group.presets).filter((preset) => {
    const key = `${preset.label}|${preset.text}`;
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}
