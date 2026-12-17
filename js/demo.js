// Malla de ejemplo: Ingeniería Civil Informática (10 semestres, 195 créditos).
// Sirve para probar la app sin subir un archivo.

function curso(id, codigo, nombre, creditos, semestre, prereqs = [], creditosMin = 0, estado = 'pendiente') {
  return { id, codigo, nombre, creditos, semestre, prereqs, creditosMin, estado };
}

export function crearMallaDemo() {
  const c = [
    // Semestre 1 — 22 cr
    curso('demo-01', 'MAT101', 'Cálculo I', 6, 1, [], 0, 'aprobado'),
    curso('demo-02', 'MAT102', 'Álgebra Lineal', 5, 1, [], 0, 'aprobado'),
    curso('demo-03', 'FIS101', 'Física I', 5, 1, [], 0, 'aprobado'),
    curso('demo-04', 'PRG101', 'Programación I', 4, 1, [], 0, 'aprobado'),
    curso('demo-05', 'ING101', 'Introducción a la Ingeniería', 2, 1, [], 0, 'aprobado'),
    // Semestre 2 — 21 cr
    curso('demo-06', 'MAT201', 'Cálculo II', 6, 2, ['MAT101'], 0, 'aprobado'),
    curso('demo-07', 'FIS201', 'Física II', 5, 2, ['FIS101', 'MAT101'], 0, 'aprobado'),
    curso('demo-08', 'PRG201', 'Programación II', 4, 2, ['PRG101'], 0, 'aprobado'),
    curso('demo-09', 'MAT203', 'Matemática Discreta', 4, 2, ['MAT102'], 0, 'aprobado'),
    curso('demo-10', 'COM201', 'Inglés I', 2, 2, [], 0, 'aprobado'),
    // Semestre 3 — 23 cr
    curso('demo-11', 'MAT301', 'Cálculo III', 5, 3, ['MAT201'], 0, 'aprobado'),
    curso('demo-12', 'MAT302', 'Ecuaciones Diferenciales', 5, 3, ['MAT201', 'MAT102'], 0, 'aprobado'),
    curso('demo-13', 'EST301', 'Probabilidad y Estadística', 4, 3, ['MAT201'], 0, 'aprobado'),
    curso('demo-14', 'PRG301', 'Estructuras de Datos', 5, 3, ['PRG201', 'MAT203'], 0, 'aprobado'),
    curso('demo-15', 'ICI301', 'Arquitectura de Computadores', 4, 3, ['PRG201'], 0, 'aprobado'),
    // Semestre 4 — 20 cr
    curso('demo-16', 'MAT401', 'Análisis Numérico', 4, 4, ['MAT302', 'PRG201']),
    curso('demo-17', 'EST401', 'Estadística Inferencial', 4, 4, ['EST301'], 0, 'cursando'),
    curso('demo-18', 'PRG401', 'Bases de Datos', 5, 4, ['PRG301'], 0, 'cursando'),
    curso('demo-19', 'ICI401', 'Sistemas Operativos', 5, 4, ['ICI301', 'PRG301']),
    curso('demo-20', 'COM401', 'Inglés II', 2, 4, ['COM201']),
    // Semestre 5 — 20 cr
    curso('demo-21', 'PRG501', 'Ingeniería de Software', 5, 5, ['PRG401']),
    curso('demo-22', 'ICI501', 'Redes de Computadores', 5, 5, ['ICI401']),
    curso('demo-23', 'ICI502', 'Lenguajes Formales y Autómatas', 4, 5, ['MAT203', 'PRG301']),
    curso('demo-24', 'ICI503', 'Investigación de Operaciones', 4, 5, ['MAT302', 'EST301']),
    curso('demo-25', 'OPT501', 'Electivo de Formación General I', 2, 5, []),
    // Semestre 6 — 21 cr
    curso('demo-26', 'ICI601', 'Inteligencia Artificial', 5, 6, ['EST301', 'PRG301']),
    curso('demo-27', 'ICI602', 'Gestión de Proyectos Informáticos', 4, 6, ['PRG501']),
    curso('demo-28', 'ICI603', 'Seguridad Informática', 4, 6, ['ICI501']),
    curso('demo-29', 'PRG601', 'Desarrollo de Aplicaciones Web', 4, 6, ['PRG401']),
    curso('demo-30', 'ICI604', 'Práctica Profesional I', 4, 6, [], 80),
    // Semestre 7 — 18 cr
    curso('demo-31', 'ICI701', 'Machine Learning', 5, 7, ['ICI601', 'EST401']),
    curso('demo-32', 'ICI702', 'Ingeniería de Datos', 4, 7, ['PRG401', 'EST401']),
    curso('demo-33', 'ICI703', 'Ética y Legislación Informática', 2, 7, []),
    curso('demo-34', 'ICI704', 'Taller de Titulación I', 3, 7, ['PRG501'], 120),
    curso('demo-35', 'OPT701', 'Electivo Profesional I', 4, 7, []),
    // Semestre 8 — 23 cr
    curso('demo-36', 'ICI801', 'Taller de Titulación II', 4, 8, ['ICI704']),
    curso('demo-37', 'ICI802', 'Computación en la Nube', 4, 8, ['ICI501', 'PRG401']),
    curso('demo-38', 'ICI803', 'Proyecto de Software', 5, 8, ['PRG501', 'PRG601']),
    curso('demo-39', 'OPT801', 'Electivo Profesional II', 4, 8, []),
    curso('demo-40', 'ICI804', 'Práctica Profesional II', 6, 8, ['ICI604'], 140),
    // Semestre 9 — 17 cr
    curso('demo-41', 'ICI901', 'Memoria de Título I', 8, 9, ['ICI801'], 165),
    curso('demo-42', 'OPT901', 'Electivo Profesional III', 4, 9, []),
    curso('demo-43', 'OPT902', 'Electivo de Formación General II', 2, 9, []),
    curso('demo-44', 'ICI902', 'Emprendimiento Tecnológico', 3, 9, ['ICI602']),
    // Semestre 10 — 10 cr
    curso('demo-45', 'ICI1001', 'Memoria de Título II', 10, 10, ['ICI901'], 185),
  ];

  const ahora = new Date().toISOString();
  return {
    version: 1,
    meta: {
      carrera: 'Ingeniería Civil Informática',
      institucion: 'Malla de ejemplo',
      creado: ahora,
      editado: ahora,
      esDemo: true,
      documento: null,
    },
    ajustes: { topeCreditos: 24, semestreActual: 'auto' },
    cursos: c,
    seleccion: [],
  };
}
