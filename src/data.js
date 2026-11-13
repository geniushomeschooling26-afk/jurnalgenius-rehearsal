export const KAKAK = [
  'Mr. Robby','Ms. Eka','Ms. Made',
  'Kak Anti','Kak Astrid','Kak Ferdi','Kak Fia',
  'Kak Misbah','Kak Putri','Kak Yuli'
];

export const MAPEL = [
  {nama:'ART',icon:'🎨'},
  {nama:'Acara/Event',icon:'🎉'},
  {nama:'Bahasa Indonesia',icon:'📖'},
  {nama:'Bahasa Inggris',icon:'🌍'},
  {nama:'Biologi',icon:'🌿'},
  {nama:'Budi Pekerti',icon:'🤝'},
  {nama:'English Club',icon:'💬'},
  {nama:'Ekonomi',icon:'📊'},
  {nama:'Fisika',icon:'⚡'},
  {nama:'IPAS',icon:'🔬'},
  {nama:'IPAT',icon:'🧪'},
  {nama:'IPST',icon:'🗺️'},
  {nama:'Kimia',icon:'⚗️'},
  {nama:'Koding',icon:'💻'},
  {nama:'Konsultasi',icon:'💡'},
  {nama:'MPLS',icon:'🏫'},
  {nama:'Matematika',icon:'🔢'},
  {nama:'PAE',icon:'📐'},
  {nama:'PKN',icon:'🏛️'},
  {nama:'PJS',icon:'⚽'},
  {nama:'Public Speaking',icon:'🎤'},
  {nama:'Sejarah',icon:'📜'},
  {nama:'Sosiologi',icon:'👥'}
];

export const MAPEL_COLORS = {
  'Bahasa Indonesia':'#f57f17','Bahasa Inggris':'#1565c0',
  'English Club':'#0277bd','Matematika':'#7b1fa2',
  'Fisika':'#303f9f','Kimia':'#00695c',
  'Biologi':'#2e7d32','IPAT':'#c62828',
  'IPST':'#6a1b9a','IPAS':'#1b5e20',
  'Ekonomi':'#e65100','Sosiologi':'#bf360c',
  'Sejarah':'#4e342e','PKN':'#33691e',
  'PJS':'#006064','ART':'#880e4f',
  'Public Speaking':'#f57f17','Koding':'#283593',
  'Budi Pekerti':'#558b2f','PAE':'#bf360c',
  'Konsultasi':'#00838f','MPLS':'#6a1b9a',
  'Acara/Event':'#f57f17'
};

export const SISWA_FILTERS = [
  { value: 'Semua', label: 'Semua Siswa' },
  { value: 'SD', label: 'SD' },
  { value: 'SMP', label: 'SMP' },
  { value: 'SMA', label: 'SMA' },
  { value: 'Independent', label: 'Independent' },
];

// `id` dipakai sebagai kunci internal dan harus unik.
// `kode` tetap disimpan untuk kebutuhan internal/pencarian, tetapi tidak ditampilkan di UI.
// `tampilSemua` menentukan siswa yang muncul pada filter "Semua Siswa".
export const SISWA = [
  // Kategori SD — urut abjad
  {id:'REG-SD001',kode:'SD001',nama:'Hanif',kelas:'SD',kategori:'SD',tampilSemua:true},
  {id:'REG-SD002',kode:'SD002',nama:'Vishal',kelas:'SD',kategori:'SD',tampilSemua:true},
  {id:'REG-SD003',kode:'SD003',nama:'Zaky',kelas:'SD',kategori:'SD',tampilSemua:true},

  // Kategori SMP — urut abjad
  {id:'REG-SMP001',kode:'SMP001',nama:'Almira (Mimi)',kelas:'SMP',kategori:'SMP',tampilSemua:true},
  {id:'REG-SMP002',kode:'SMP002',nama:'Brian',kelas:'SMP',kategori:'SMP',tampilSemua:true},

  // Kategori SMA — urut abjad
  {id:'REG-SMA003',kode:'SMA003',nama:'Cantika',kelas:'SMA',kategori:'SMA',tampilSemua:true},
  {id:'REG-SMA006',kode:'SMA006',nama:'Faneya',kelas:'SMA',kategori:'SMA',tampilSemua:true},
  {id:'REG-SMA007',kode:'SMA007',nama:'Farras',kelas:'SMA',kategori:'SMA',tampilSemua:true},
  {id:'REG-SMA008',kode:'SMA008',nama:'Fatih',kelas:'SMA',kategori:'SMA',tampilSemua:true},
  {id:'REG-SMA009',kode:'SMA009',nama:'Feola',kelas:'SMA',kategori:'SMA',tampilSemua:true},
  {id:'REG-SMA016',kode:'SMA016',nama:'Shane',kelas:'SMA',kategori:'SMA',tampilSemua:true},
  {id:'REG-SMA010',kode:'SMA010',nama:'Fikri',kelas:'SMA',kategori:'SMA',tampilSemua:true},
  {id:'REG-SMA014',kode:'SMA014',nama:'Rama',kelas:'SMA',kategori:'SMA',tampilSemua:true},
  {id:'REG-SMA017',kode:'SMA017',nama:'Wahyu',kelas:'SMA',kategori:'SMA',tampilSemua:true},

  // Kategori Independent — urut abjad
  {id:'IND-SMA001',kode:'SMA001',nama:'Amilia',kelas:'SMA',kategori:'Independent'},
  {id:'IND-SD001',kode:'SD001',nama:'Azzam',kelas:'SD',kategori:'Independent',tampilSemua:true},
  {id:'IND-SD002',kode:'SD002',nama:'Fathimah (Mima)',kelas:'SD',kategori:'Independent'},
  {id:'IND-SMA002',kode:'SMA002',nama:'Jessiah',kelas:'SMA',kategori:'Independent',tampilSemua:true},
  {id:'IND-SD004',kode:'SD004',nama:'Jovita',kelas:'SD',kategori:'Independent'},
  {id:'IND-SMP001',kode:'SMP001',nama:'Maryam',kelas:'SMP',kategori:'Independent'},
  {id:'IND-SMP002',kode:'SMP002',nama:'Nasib',kelas:'SMP',kategori:'Independent'},
  {id:'IND-SMA003',kode:'SMA003',nama:'Obi',kelas:'SMA',kategori:'Independent'},
  {id:'IND-SMP003',kode:'SMP003',nama:'Rasyid',kelas:'SMP',kategori:'Independent'},
  {id:'IND-SMA004',kode:'SMA004',nama:'Rausyan',kelas:'SMA',kategori:'Independent'},
  {id:'IND-SD003',kode:'SD003',nama:'Richie',kelas:'SD',kategori:'Independent',tampilSemua:true},
];

export function siswaMeta(siswa) {
  return siswa.kelas;
}


export const AV_COLORS = ['#4f46e5','#059669','#d97706','#dc2626','#0891b2','#7c3aed','#db2777','#65a30d','#0369a1','#b45309'];
