const NAV_GROUPS = [
  {
    label: null,
    items: [{ id: 'dashboard', icon: '▦', label: 'Dashboard', ready: true }],
  },
  {
    label: 'Master Data',
    items: [
      { id: 'teachers', icon: '♙', label: 'Pengajar', ready: true },
      { id: 'students', icon: '◎', label: 'Siswa', ready: true },
      { id: 'academic-profiles', icon: '▣', label: 'Biodata Akademik & Wali', ready: true },
      { id: 'subjects', icon: '▤', label: 'Mata Pelajaran', ready: true },
    ],
  },
  {
    label: 'Jurnal',
    items: [{ id: 'recap', icon: '≣', label: 'Rekap Sesi', ready: true }],
  },
  {
    label: 'Laporan Akademik',
    items: [
      { id: 'counselor-reports', icon: '≣', label: 'Laporan Konselor', ready: true },
      { id: 'monthly-attitudes', icon: '▤', label: 'Penilaian Sikap Bulanan', ready: true },
      { id: 'student-report-preview', icon: '▥', label: 'Pratinjau Laporan Siswa', ready: true },
    ],
  },
  {
    label: 'Sistem',
    items: [{ id: 'sync', icon: '↻', label: 'Sinkronisasi', ready: true }],
  },
];

export default function AdminNav({ active = 'dashboard', onNavigate }) {
  return (
    <nav className="admin-nav" aria-label="Navigasi admin">
      {NAV_GROUPS.map((group, index) => (
        <div className="admin-nav-group" key={group.label || index}>
          {group.label && <div className="admin-nav-label">{group.label}</div>}
          {group.items.map((item) => {
            const isReady = Boolean(item.ready);
            return (
              <button
                type="button"
                key={item.id}
                className={`admin-nav-item ${active === item.id ? 'active' : ''}`}
                onClick={() => onNavigate(item)}
                aria-disabled={!isReady}
              >
                <span className="admin-nav-icon">{item.icon}</span>
                <span>{item.label}</span>
                {!isReady && <span className="admin-nav-soon">Segera</span>}
              </button>
            );
          })}
        </div>
      ))}
    </nav>
  );
}
