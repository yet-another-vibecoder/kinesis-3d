import type {
  AthleteProfileId,
  BmiCategory,
  JointId,
  KneeActivityId,
  KneeStructureId,
  Lang,
  LoadLevel,
  ShoulderActivityId,
  ShoulderStructureId,
  SportId,
} from '../biomechanics/types.ts';

export interface SportTranslation {
  name: string;
  subtitle: string;
  phases: [string, string, string, string];
}

export interface KneeStructureTranslation {
  name: string;
  clinicalNote: string;
}

export interface TranslationPack {
  appTitle: string;
  modes: {
    wholeBody: string;
    knee: string;
    shoulder: string;
  };
  tabs: {
    sports: string;
    kneeControls: string;
    shoulderControls: string;
    body: string;
    charts: string;
  };
  collapsedBar: {
    cycle: string;
    sports: string;
    body: string;
    knee: string;
    shoulder: string;
    view: string;
  };
  header: {
    csvExport: string;
    demoVideo: string;
  };
  legend: {
    title: string;
    low: string;
    moderate: string;
    high: string;
  };
  hud: {
    details: string;
    hide: string;
    peakJoint: string;
    grf: string;
    kneeLoad: string;
    shoulderLoad: string;
    powerHr: string;
    flexion: string;
    tfjComp: string;
    aclTension: string;
    meniscusPressure: string;
    screwHome: string;
    rollback: string;
    elevation: string;
    subacromial: string;
    ghReaction: string;
    supraspinatus: string;
    rhythmLabel: string;
  };
  overlays: {
    resetCamera: string;
    xray: string;
    exploded: string;
    deepLayer: string;
    liveJoints: string;
    expandFull: string;
    liveSyncTag: string;
    hidePanel: string;
    showPanel: string;
    layerSkin: string;
    layerEcorche: string;
    layerSkeleton: string;
    focusLabel: string;
    focusBody: string;
    focusShoulders: string;
    focusKnees: string;
    jointCallouts: string;
    jumpPeak: string;
    cycleLoad: string;
  };
  controls: {
    play: string;
    pause: string;
    speed: string;
    cyclePhase: string;
    intensity: string;
    phaseLabel: string;
    toKnee3D: string;
    toShoulder3D: string;
    toWholeBody: string;
    grfLabel: string;
    waterThrustLabel: string;
    pedalForceLabel: string;
    rowingForceLabel: string;
    powerLabel: string;
    energyLabel: string;
    musclesTitle: string;
    jointsTitle: string;
    torqueUnit: string;
    compUnit: string;
    bwUnit: string;
    kcalUnit: string;
    wattUnit: string;
  };
  kneePanel: {
    activitiesTitle: string;
    flexionDeg: string;
    loadBw: string;
    anteriorShearN: string;
    varusValgusDeg: string;
    rotationDeg: string;
    structuresTitle: string;
    xrayMode: string;
    explodedView: string;
  };
  shoulderPanel: {
    activitiesTitle: string;
    elevationDeg: string;
    planeDeg: string;
    axialRotDeg: string;
    externalLoadKg: string;
    structuresTitle: string;
    isolateDeep: string;
  };
  bodyPanel: {
    profilesTitle: string;
    sexLabel: string;
    male: string;
    female: string;
    heightLabel: string;
    weightLabel: string;
    ageLabel: string;
    summaryTitle: string;
    bmi: string;
    qAngle: string;
    lever: string;
    aclLimit: string;
    maxHr: string;
    bmr: string;
    cm: string;
    kg: string;
    yrs: string;
    bpm: string;
    kcalDay: string;
  };
  inspector: {
    titleJoint: string;
    titleStructure: string;
    titleShoulderStructure: string;
    leftSide: string;
    rightSide: string;
    torque: string;
    compression: string;
    biomechanics: string;
    prevention: string;
    youngModulus: string;
    currentLoad: string;
    clinicalNote: string;
    close: string;
    hintSelect: string;
  };
  charts: {
    wholeBodyTitle: string;
    kneeTitle: string;
    shoulderTitle: string;
    phaseHint: string;
    angleHint: string;
    asymmetryTitle: string;
    safetyTitle: string;
    cuffTitle: string;
    jointCol: string;
    leftCol: string;
    rightCol: string;
    diffCol: string;
    ligCol: string;
    cuffCol: string;
    strainCol: string;
    forceCol: string;
    safetyCol: string;
    downloadCsv: string;
    tfjLabel: string;
    pfjLabel: string;
    ghForceLabel: string;
    clearanceLabel: string;
  };
  demoModal: {
    title: string;
    subtitle: string;
    formatLabel: string;
    startBtn: string;
    cancelBtn: string;
    downloadBtn: string;
    recordingStatus: string;
    readyStatus: string;
    actsTitle: string;
    closeBtn: string;
    noSupport: string;
  };
  loadLevels: Record<LoadLevel, string>;
  bmiCategories: Record<BmiCategory, string>;
  profiles: Record<AthleteProfileId, string>;
  joints: Record<JointId, string>;
  sports: Record<SportId, SportTranslation>;
  kneeActivities: Record<KneeActivityId, string>;
  kneeStructures: Record<KneeStructureId, KneeStructureTranslation>;
  shoulderActivities: Record<ShoulderActivityId, string>;
  shoulderStructures: Record<ShoulderStructureId, KneeStructureTranslation>;
}

const RU: TranslationPack = {
  appTitle: 'Kinesis 3D',
  modes: {
    wholeBody: 'Всё тело 3D',
    knee: 'Колено 3D',
    shoulder: 'Плечо 3D',
  },
  tabs: {
    sports: 'Виды спорта',
    kneeControls: 'Колено',
    shoulderControls: 'Плечо',
    body: 'Параметры тела',
    charts: 'Графики',
  },
  collapsedBar: {
    cycle: 'Цикл',
    sports: 'Спорт',
    body: 'Тело',
    knee: 'Колено',
    shoulder: 'Плечо',
    view: 'Вид',
  },
  header: {
    csvExport: 'Экспорт CSV',
    demoVideo: 'DEMO видео',
  },
  legend: {
    title: 'Нагрузка:',
    low: 'Низкая',
    moderate: 'Средняя',
    high: 'Высокая',
  },
  hud: {
    details: 'Детали',
    hide: 'Скрыть',
    peakJoint: 'Пик. сустав',
    grf: 'Реакция опоры',
    kneeLoad: 'Колено',
    shoulderLoad: 'Плечо',
    powerHr: 'Мощн. / ЧСС',
    flexion: 'Сгибание',
    tfjComp: 'Сжатие ТФС',
    aclTension: 'Натяж. ПКС',
    meniscusPressure: 'Мениски',
    screwHome: 'Винт',
    rollback: 'Откат',
    elevation: 'Подъём руки',
    subacromial: 'Зазор акром.',
    ghReaction: 'Сжатие ГПС',
    supraspinatus: 'Надостная',
    rhythmLabel: 'Ритм',
  },
  overlays: {
    resetCamera: 'Сброс',
    xray: 'Рентген',
    exploded: 'Разнос',
    deepLayer: 'Глубокий слой',
    liveJoints: 'Колено + Плечо',
    expandFull: 'Открыть детально',
    liveSyncTag: 'Синхронно со спортом',
    hidePanel: 'Свернуть (H)',
    showPanel: 'Панель (H)',
    layerSkin: 'Кожа',
    layerEcorche: 'Мышцы',
    layerSkeleton: 'Скелет',
    focusLabel: 'Фокус',
    focusBody: 'Тело',
    focusShoulders: 'Плечи',
    focusKnees: 'Колени',
    jointCallouts: 'Метки',
    jumpPeak: 'Пик',
    cycleLoad: 'Цикл нагрузки',
  },
  controls: {
    play: 'Старт',
    pause: 'Пауза',
    speed: 'Скорость',
    cyclePhase: 'Фаза цикла',
    intensity: 'Интенсивность',
    phaseLabel: 'Фаза',
    toKnee3D: 'Колено 3D',
    toShoulder3D: 'Плечо 3D',
    toWholeBody: 'Всё тело 3D',
    grfLabel: 'Реакция опоры',
    waterThrustLabel: 'Тяга в воде',
    pedalForceLabel: 'Усилие на педаль',
    rowingForceLabel: 'Тяга / упор',
    powerLabel: 'Мощность',
    energyLabel: 'Энергозатраты',
    musclesTitle: 'Активность мышц (% МПС)',
    jointsTitle: 'Ключевые суставы (клик для инспектора)',
    torqueUnit: 'Н·м',
    compUnit: 'кН',
    bwUnit: '× веса',
    kcalUnit: 'ккал/ч',
    wattUnit: 'Вт',
  },
  kneePanel: {
    activitiesTitle: 'Тренажёры и тесты',
    flexionDeg: 'Сгибание',
    loadBw: 'Осевая нагрузка',
    anteriorShearN: 'Передний сдвиг',
    varusValgusDeg: 'Варус / Вальгус',
    rotationDeg: 'Ротация голени',
    structuresTitle: 'Анатомические структуры (15)',
    xrayMode: 'Рентген костей',
    explodedView: 'Разнесённый вид',
  },
  shoulderPanel: {
    activitiesTitle: 'Движения и клинические тесты',
    elevationDeg: 'Подъём руки',
    planeDeg: 'Плоскость подъёма',
    axialRotDeg: 'Ротация плеча',
    externalLoadKg: 'Нагрузка в кисти',
    structuresTitle: 'Анатомические структуры плеча (15)',
    isolateDeep: 'Скрыть дельту/грудь',
  },
  bodyPanel: {
    profilesTitle: 'Быстрые профили атлета',
    sexLabel: 'Пол',
    male: 'Мужчина',
    female: 'Женщина',
    heightLabel: 'Рост',
    weightLabel: 'Вес',
    ageLabel: 'Возраст',
    summaryTitle: 'Производные метрики',
    bmi: 'ИМТ',
    qAngle: 'Q-угол',
    lever: 'Коэфф. рычага',
    aclLimit: 'Прочность ПКС',
    maxHr: 'Макс. ЧСС',
    bmr: 'Базовый обмен',
    cm: 'см',
    kg: 'кг',
    yrs: 'лет',
    bpm: 'уд/мин',
    kcalDay: 'ккал/сут',
  },
  inspector: {
    titleJoint: 'Инспектор сустава',
    titleStructure: 'Инспектор ткани колена',
    titleShoulderStructure: 'Инспектор ткани плеча',
    leftSide: 'Левый (Л)',
    rightSide: 'Правый (П)',
    torque: 'Момент',
    compression: 'Компрессия',
    biomechanics: 'Биомеханика',
    prevention: 'Профилактика перегрузки',
    youngModulus: 'Модуль упругости E',
    currentLoad: 'Текущее состояние',
    clinicalNote: 'Клиническая заметка',
    close: 'Закрыть',
    hintSelect: 'Нажмите на сустав или ткань в 3D',
  },
  charts: {
    wholeBodyTitle: 'Кривая нагрузки суставов по фазе (клик — перемотка)',
    kneeTitle: 'Реакция суставов (кН) и деформация связок (%) 0°–140°',
    shoulderTitle: 'Нагрузка манжеты (%) и субакромиальный зазор (мм) 0°–175°',
    phaseHint: 'Нажмите на график для выбора фазы',
    angleHint: 'Нажмите на график для выбора угла сгибания',
    asymmetryTitle: 'Матрица асимметрии Л / П',
    safetyTitle: 'Запас прочности связок колена',
    cuffTitle: 'Запас прочности ротаторной манжеты',
    jointCol: 'Сустав',
    leftCol: 'Л (%)',
    rightCol: 'П (%)',
    diffCol: 'Разница',
    ligCol: 'Связка',
    cuffCol: 'Мышца',
    strainCol: 'Деформ.',
    forceCol: 'Сила',
    safetyCol: 'Запас',
    downloadCsv: 'Скачать CSV',
    tfjLabel: 'ТФС (кН)',
    pfjLabel: 'ПФС (кН)',
    ghForceLabel: 'ГПС (кН)',
    clearanceLabel: 'Зазор (мм)',
  },
  demoModal: {
    title: 'Экспорт DEMO-видео для Facebook',
    subtitle: 'Автоматический 5-актовый 20-сек. ролик локально в браузере (WebGL + 2D HUD)',
    formatLabel: 'Формат видео',
    startBtn: 'Записать DEMO (20 с)',
    cancelBtn: 'Остановить',
    downloadBtn: 'Скачать видео',
    recordingStatus: 'Идёт запись...',
    readyStatus: 'Видео готово к публикации',
    actsTitle: 'Сценарий (5 актов)',
    closeBtn: 'Закрыть',
    noSupport: 'Браузер не поддерживает MediaRecorder / captureStream.',
  },
  loadLevels: {
    low: 'Низкая',
    moderate: 'Средняя',
    high: 'Высокая',
  },
  bmiCategories: {
    underweight: 'Дефицит',
    normal: 'Норма',
    overweight: 'Избыток',
    obese: 'Ожирение',
  },
  profiles: {
    male_athlete: 'Атлет (М)',
    female_athlete: 'Атлетка (Ж)',
    tall_athlete: 'Высокий (198 см)',
    masters_athlete: 'Мастер (58 лет)',
  },
  joints: {
    ankle: 'Голеностоп',
    knee: 'Колено',
    hip: 'Тазобедренный',
    lumbar: 'Поясница',
    shoulder: 'Плечо',
    elbow: 'Локоть',
  },
  sports: {
    football: {
      name: 'Футбол',
      subtitle: 'Удар и стабилизация опорной ноги',
      phases: [
        'Разбег и постановка опорной ноги',
        'Замах ударной ноги назад',
        'Удар по мячу и пик опоры',
        'Сопровождение и стабилизация',
      ],
    },
    basketball: {
      name: 'Баскетбол',
      subtitle: 'Бросок в прыжке и приземление',
      phases: [
        'Подсед и заряд перед прыжком',
        'Взрывное отталкивание вверх',
        'Выпуск мяча в верхней точке',
        'Амортизация при приземлении',
      ],
    },
    tennis: {
      name: 'Теннис',
      subtitle: 'Подача / форхенд с ротацией корпуса',
      phases: [
        'Разножка и замах (скручивание)',
        'Спуск ракетки и заряд ног',
        'Хлёсткий удар и разгон плеча',
        'Проводка и торможение',
      ],
    },
    padel: {
      name: 'Падел',
      subtitle: 'Компактный форхенд и игра от стекла',
      phases: [
        'Сплит-степ и компактный замах',
        'Выпад и выход на точку удара',
        'Плотный резаный удар по центру ракетки',
        'Контролируемое сопровождение и возврат',
      ],
    },
    golf: {
      name: 'Гольф',
      subtitle: 'Полный свинг драйвером (X-фактор)',
      phases: [
        'Стойка (Address) и отведение клюшки',
        'Вершина замаха (90° скручивание плеч)',
        'Переход от таза и удар по мячу (Impact)',
        'Высокий сбалансированный финиш',
      ],
    },
    running: {
      name: 'Бег',
      subtitle: 'Фаза опоры и отталкивания',
      phases: [
        'Постановка левой стопы',
        'Пронос и отталкивание слева',
        'Постановка правой стопы',
        'Полётная фаза и вынос бедра',
      ],
    },
    cycling: {
      name: 'Велоспорт',
      subtitle: 'Педалирование по кругу',
      phases: [
        'Верхняя мёртвая точка (Л)',
        'Силовое продавливание вниз',
        'Нижняя точка и протяжка назад',
        'Подъём педали (подтягивание)',
      ],
    },
    swimming: {
      name: 'Плавание (кроль)',
      subtitle: 'Вольный стиль, высокий локоть и 6-ударный кроль',
      phases: [
        'Вход кисти и скользящее вытяжение',
        'Высокий локоть: захват и пронос под грудью',
        'Толчок у бедра и боковой вдох',
        'Расслабленный пронос над водой',
      ],
    },
    breaststroke: {
      name: 'Плавание (брасс)',
      subtitle: 'Симметричный гребок, вдох и толчок «лягушкой»',
      phases: [
        'Обтекаемое скольжение в стрелочке',
        'Разведение рук, высокий локоть и вдох',
        'Выброс рук вперёд и толчок ногами (whip-kick)',
        'Сведение стоп и фаза ускорения',
      ],
    },
    weightlifting: {
      name: 'Тяжёлая атлетика',
      subtitle: 'Глубокий присед со штангой на плечах',
      phases: [
        'Контролируемое опускание',
        'Нижняя точка (глубокий сед)',
        'Мощный съём из нижней точки',
        'Фиксация и дожим вверху',
      ],
    },
    volleyball: {
      name: 'Волейбол',
      subtitle: 'Нападающий удар в прыжке и приземление',
      phases: [
        'Напрыжка и тормозящий стопорящий шаг',
        'Мощный мах и выпрыгивание',
        'Удар по мячу в безопорной фазе',
        'Жёсткая амортизация на две ноги',
      ],
    },
    rowing: {
      name: 'Гребля',
      subtitle: 'Захват, толчок ногами и протяжка',
      phases: [
        'Захват (сжатая группировка)',
        'Взрывной толчок ногами',
        'Раскрытие спины и тяга рукояти',
        'Контролируемый возврат вперёд',
      ],
    },
    boxing: {
      name: 'Бокс',
      subtitle: 'Двойка: левый джеб и силовой правый кросс',
      phases: [
        'Левый джеб из высокой стойки (правая у подбородка)',
        'Возврат джеба и перенос опоры',
        'Разворот задней стопы и правый кросс',
        'Возврат обеих перчаток в защиту',
      ],
    },
  },
  kneeActivities: {
    walk: 'Ходьба',
    squat: 'Присед',
    run: 'Бег',
    landing: 'Прыжок / приземл.',
    stairs: 'Лестница',
    lachman: 'Тест Лахмана',
    bike: 'Велотренажёр',
    rowing: 'Гребной эргометр',
  },
  kneeStructures: {
    femur: {
      name: 'Бедренная кость',
      clinicalNote: 'Дистальные мыщелки совершают перекатывание и задний откат (до 14 мм) при глубоком сгибании.',
    },
    tibia: {
      name: 'Большеберцовая кость',
      clinicalNote: 'Несёт основную осевую нагрузку; при разгибании 0°–25° реализует наружную ротацию «винта».',
    },
    fibula: {
      name: 'Малоберцовая кость',
      clinicalNote: 'Головка служит местом крепления латеральной коллатеральной связки и двуглавой мышцы бедра.',
    },
    patella: {
      name: 'Надколенник',
      clinicalNote: 'Увеличивает плечо силы квадрицепса на 25–30%; пик компрессии в борозде при сгибании 60°–110°.',
    },
    cartilage: {
      name: 'Суставной хрящ',
      clinicalNote: 'Гиалиновый слой (2–4 мм) с низким трением; чувствителен к ударным пикам и возрастному истончению.',
    },
    medial_meniscus: {
      name: 'Медиальный мениск',
      clinicalNote: 'C-образный хрящевой стабилизатор, перераспределяющий до 55% нагрузки; перегружается при варусе.',
    },
    lateral_meniscus: {
      name: 'Латеральный мениск',
      clinicalNote: 'Более подвижный O-образный мениск; принимает повышенное давление при вальгусной установке.',
    },
    acl: {
      name: 'Передняя крестообразная связка (ПКС)',
      clinicalNote: 'Удерживает передний сдвиг голени и ротацию; максимальный риск при сгибании 10°–35° и вальгусе.',
    },
    pcl: {
      name: 'Задняя крестообразная связка (ЗКС)',
      clinicalNote: 'Основной ограничитель заднего смещения голени; натягивается в глубоком сгибании > 70°.',
    },
    mcl: {
      name: 'Медиальная коллатеральная связка (БКС)',
      clinicalNote: 'Стабилизирует сустав от вальгусного отклонения внутрь и наружной ротации голени.',
    },
    lcl: {
      name: 'Латеральная коллатеральная связка (МКС)',
      clinicalNote: 'Противостоит варусному отклонению наружу; крепится от латерального надмыщелка к головке малоберцовой кости.',
    },
    patellar_tendon: {
      name: 'Собственная связка надколенника',
      clinicalNote: 'Передаёт разгибательное усилие квадрицепса на бугристость большеберцовой кости.',
    },
    quad_tendon: {
      name: 'Сухожилие квадрицепса',
      clinicalNote: 'Огибает передний блок бедренной кости при сгибании и передаёт тягу к верхнему полюсу надколенника.',
    },
    quadriceps: {
      name: 'Четырёхглавая мышца бедра',
      clinicalNote: 'Главный разгибатель и эксцентрический амортизатор приземлений и приседаний.',
    },
    hamstrings: {
      name: 'Мышцы задней группы бедра',
      clinicalNote: 'Синергисты ПКС: тянут голень назад, разгружая переднюю крестообразную связку при ударах и прыжках.',
    },
  },
  shoulderActivities: {
    abduction: 'Отведение 0°–175°',
    scaption: 'Плоскость лопатки',
    external_rotation: 'Наружная ротация',
    throwing: 'Подача / Бросок',
    overhead_press: 'Жим над головой',
    swimming_catch: 'Гребок в плавании',
    apprehension: 'Тест предчувствия',
  },
  shoulderStructures: {
    humerus: {
      name: 'Плечевая кость',
      clinicalNote: 'Головка плеча совершает скольжение и вращение в суставной впадине; большой бугорок проходит под акромионом в дуге 60°–120°.',
    },
    scapula: {
      name: 'Лопатка (Акромион и клюв.)',
      clinicalNote: 'Обеспечивает 1/3 полного подъёма руки за счёт ротации вверх (ритм 2:1) и заднего наклона, расширяя субакромиальный просвет.',
    },
    glenoid: {
      name: 'Суставная впадина (Гленоид)',
      clinicalNote: 'Неглубокая грушевидная впадина, обеспечивающая максимальную подвижность за счёт динамической стабилизации манжетой.',
    },
    clavicle: {
      name: 'Ключица',
      clinicalNote: 'Действует как жёсткая распорка, удерживая плечевой сустав кнаружи и приподнимаясь на 25°–30° при подъёме руки.',
    },
    shoulder_cartilage: {
      name: 'Суставной хрящ',
      clinicalNote: 'Гиалиновый слой головки плеча и гленоида (1.5–2.5 мм), снижающий трение при высоких угловых скоростях.',
    },
    labrum: {
      name: 'Суставная губа (Лабрум)',
      clinicalNote: 'Фиброзно-хрящевой ободок, углубляющий гленоид на 50%; уязвим при пиковой наружной ротации (SLAP / Банкарт).',
    },
    supraspinatus: {
      name: 'Надостная мышца',
      clinicalNote: 'Инициирует отведение и центрирует головку плеча; проходит прямо под сводом акромиона и чаще других подвержена импинджменту.',
    },
    infraspinatus: {
      name: 'Подостная мышца',
      clinicalNote: 'Главный наружный ротатор и задний стабилизатор головки плеча; тормозит руку после мощного броска или подачи.',
    },
    subscapularis: {
      name: 'Подлопаточная мышца',
      clinicalNote: 'Крупнейшая мышца манжеты: мощный внутренний ротатор и главный передний динамический стабилизатор сустава.',
    },
    teres_minor: {
      name: 'Малая круглая мышца',
      clinicalNote: 'Ассистирует подостной в наружной ротации, особенно в отведённом положении 90° при подаче и броске.',
    },
    biceps_tendon: {
      name: 'Сухожилие дл. головки бицепса',
      clinicalNote: 'Крепится к верхнему краю суставной губы и перегибается через межбугорковую борозду, прижимая головку плеча вниз.',
    },
    gh_ligaments: {
      name: 'Суставно-плечевые связки',
      clinicalNote: 'Передний и нижний связочный гамак (IGHL/MGHL), критически натягивающийся при отведении 90° и наружной ротации.',
    },
    cc_ligaments: {
      name: 'Клювовидно-ключичные связки',
      clinicalNote: 'Коническая и трапециевидная связки синхронизируют подъём ключицы с вращением лопатки.',
    },
    deltoid: {
      name: 'Дельтовидная мышца',
      clinicalNote: 'Главный двигатель отведения и сгибания плеча; её восходящий сдвиг должен уравновешиваться компрессией манжеты.',
    },
    pectoralis: {
      name: 'Большая грудная мышца',
      clinicalNote: 'Мощный приводящий и внутренне-ротирующий двигатель при ударах, гребке и жимах.',
    },
  },
};

const EN: TranslationPack = {
  appTitle: 'Kinesis 3D',
  modes: {
    wholeBody: 'Whole-Body 3D',
    knee: 'Knee 3D',
    shoulder: 'Shoulder 3D',
  },
  tabs: {
    sports: 'Sports',
    kneeControls: 'Knee',
    shoulderControls: 'Shoulder',
    body: 'Body Params',
    charts: 'Charts',
  },
  collapsedBar: {
    cycle: 'Play',
    sports: 'Sports',
    body: 'Body',
    knee: 'Knee',
    shoulder: 'Shoulder',
    view: 'View',
  },
  header: {
    csvExport: 'Export CSV',
    demoVideo: 'DEMO Video',
  },
  legend: {
    title: 'Load:',
    low: 'Low',
    moderate: 'Moderate',
    high: 'High',
  },
  hud: {
    details: 'Details',
    hide: 'Hide',
    peakJoint: 'Peak Joint',
    grf: 'GRF',
    kneeLoad: 'Knee',
    shoulderLoad: 'Shoulder',
    powerHr: 'Power / HR',
    flexion: 'Flexion',
    tfjComp: 'TFJ Comp.',
    aclTension: 'ACL Strain',
    meniscusPressure: 'Menisci',
    screwHome: 'Screw-Home',
    rollback: 'Rollback',
    elevation: 'Elevation',
    subacromial: 'Subacromial',
    ghReaction: 'GH Force',
    supraspinatus: 'Supraspinatus',
    rhythmLabel: 'Rhythm',
  },
  overlays: {
    resetCamera: 'Reset',
    xray: 'X-Ray',
    exploded: 'Exploded',
    deepLayer: 'Deep Cuff',
    liveJoints: 'Knee + Shoulder',
    expandFull: 'Open full view',
    liveSyncTag: 'Synced to sport',
    hidePanel: 'Collapse (H)',
    showPanel: 'Panel (H)',
    layerSkin: 'Skin',
    layerEcorche: 'Muscles',
    layerSkeleton: 'Skeleton',
    focusLabel: 'Focus',
    focusBody: 'Body',
    focusShoulders: 'Shoulders',
    focusKnees: 'Knees',
    jointCallouts: 'Tags',
    jumpPeak: 'Peak',
    cycleLoad: 'Load Cycle',
  },
  controls: {
    play: 'Play',
    pause: 'Pause',
    speed: 'Speed',
    cyclePhase: 'Cycle Phase',
    intensity: 'Intensity',
    phaseLabel: 'Phase',
    toKnee3D: 'Knee 3D',
    toShoulder3D: 'Shoulder 3D',
    toWholeBody: 'Whole-Body 3D',
    grfLabel: 'Ground Reaction',
    waterThrustLabel: 'Water Thrust',
    pedalForceLabel: 'Pedal Force',
    rowingForceLabel: 'Handle & Foot',
    powerLabel: 'Mech. Power',
    energyLabel: 'Energy Cost',
    musclesTitle: 'Muscle Activation (% MVC)',
    jointsTitle: 'Key Joints (click to inspect)',
    torqueUnit: 'N·m',
    compUnit: 'kN',
    bwUnit: '× BW',
    kcalUnit: 'kcal/h',
    wattUnit: 'W',
  },
  kneePanel: {
    activitiesTitle: 'Activities & Clinical Tests',
    flexionDeg: 'Flexion Angle',
    loadBw: 'Axial Load',
    anteriorShearN: 'Anterior Shear',
    varusValgusDeg: 'Varus / Valgus',
    rotationDeg: 'Tibial Rotation',
    structuresTitle: 'Anatomical Structures (15)',
    xrayMode: 'Bone X-Ray',
    explodedView: 'Exploded View',
  },
  shoulderPanel: {
    activitiesTitle: 'Motions & Clinical Tests',
    elevationDeg: 'Arm Elevation',
    planeDeg: 'Elevation Plane',
    axialRotDeg: 'Axial Rotation',
    externalLoadKg: 'External Load',
    structuresTitle: 'Shoulder Structures (15)',
    isolateDeep: 'Hide Deltoid/Pec',
  },
  bodyPanel: {
    profilesTitle: 'Quick Athlete Profiles',
    sexLabel: 'Sex',
    male: 'Male',
    female: 'Female',
    heightLabel: 'Height',
    weightLabel: 'Weight',
    ageLabel: 'Age',
    summaryTitle: 'Derived Biomechanics',
    bmi: 'BMI',
    qAngle: 'Q-Angle',
    lever: 'Lever Factor',
    aclLimit: 'ACL Failure',
    maxHr: 'Max HR',
    bmr: 'BMR',
    cm: 'cm',
    kg: 'kg',
    yrs: 'yrs',
    bpm: 'bpm',
    kcalDay: 'kcal/d',
  },
  inspector: {
    titleJoint: 'Joint Inspector',
    titleStructure: 'Knee Tissue Inspector',
    titleShoulderStructure: 'Shoulder Tissue Inspector',
    leftSide: 'Left (L)',
    rightSide: 'Right (R)',
    torque: 'Torque',
    compression: 'Compression',
    biomechanics: 'Biomechanics',
    prevention: 'Overload Prevention',
    youngModulus: 'Elastic Modulus E',
    currentLoad: 'Live Tissue State',
    clinicalNote: 'Clinical Note',
    close: 'Close',
    hintSelect: 'Click a joint or knee tissue in 3D',
  },
  charts: {
    wholeBodyTitle: 'Joint Load Curve Across Cycle (click to scrub)',
    kneeTitle: 'Joint Forces (kN) & Ligament Strain (%) 0°–140°',
    shoulderTitle: 'Rotator Cuff Load (%) & Subacromial Space (mm) 0°–175°',
    phaseHint: 'Click chart to jump to phase',
    angleHint: 'Click chart to select flexion angle',
    asymmetryTitle: 'L / R Asymmetry Matrix',
    safetyTitle: 'Ligament Safety Factor Matrix',
    cuffTitle: 'Rotator Cuff Safety Factor Matrix',
    jointCol: 'Joint',
    leftCol: 'L (%)',
    rightCol: 'R (%)',
    diffCol: 'Diff',
    ligCol: 'Ligament',
    cuffCol: 'Cuff',
    strainCol: 'Strain',
    forceCol: 'Force',
    safetyCol: 'Safety',
    downloadCsv: 'Download CSV',
    tfjLabel: 'TFJ (kN)',
    pfjLabel: 'PFJ (kN)',
    ghForceLabel: 'GH (kN)',
    clearanceLabel: 'Space (mm)',
  },
  demoModal: {
    title: 'Export Facebook DEMO Video',
    subtitle: 'Automated 5-act 20s showcase rendered locally in browser (WebGL + 2D HUD)',
    formatLabel: 'Video Aspect Format',
    startBtn: 'Record DEMO (20s)',
    cancelBtn: 'Stop',
    downloadBtn: 'Download Video',
    recordingStatus: 'Recording...',
    readyStatus: 'Ready for upload',
    actsTitle: 'Storyboard (5 Acts)',
    closeBtn: 'Close',
    noSupport: 'Browser does not support MediaRecorder / captureStream.',
  },
  loadLevels: {
    low: 'Low',
    moderate: 'Moderate',
    high: 'High',
  },
  bmiCategories: {
    underweight: 'Underweight',
    normal: 'Normal',
    overweight: 'Overweight',
    obese: 'Obese',
  },
  profiles: {
    male_athlete: 'Athlete (M)',
    female_athlete: 'Athlete (F)',
    tall_athlete: 'Tall (198 cm)',
    masters_athlete: 'Masters (58y)',
  },
  joints: {
    ankle: 'Ankle',
    knee: 'Knee',
    hip: 'Hip',
    lumbar: 'Lumbar',
    shoulder: 'Shoulder',
    elbow: 'Elbow',
  },
  sports: {
    football: {
      name: 'Football',
      subtitle: 'Kick strike & plant-leg stabilization',
      phases: [
        'Approach & plant-foot strike',
        'Hip extension backswing',
        'Ball impact & peak plant load',
        'Follow-through & deceleration',
      ],
    },
    basketball: {
      name: 'Basketball',
      subtitle: 'Jump shot & landing absorption',
      phases: [
        'Countermovement load',
        'Explosive vertical takeoff',
        'Apex jump-shot release',
        'High-impact landing absorption',
      ],
    },
    tennis: {
      name: 'Tennis',
      subtitle: 'Serve / forehand kinetic chain rotation',
      phases: [
        'Split step & trunk coil',
        'Racket drop & leg drive',
        'Forward whip & ball strike',
        'Follow-through deceleration',
      ],
    },
    padel: {
      name: 'Padel',
      subtitle: 'Compact slice drive & glass-wall defense',
      phases: [
        'Low split-step & compact prep',
        'Forward lunge & slot entry',
        'Flat/slice sweet-spot contact',
        'Controlled follow-through & recovery',
      ],
    },
    golf: {
      name: 'Golf',
      subtitle: 'Full driver swing & hip-shoulder X-factor',
      phases: [
        'Athletic address & wide takeaway',
        'Top of backswing (90° shoulder coil)',
        'Hip-first transition & crisp impact',
        'Balanced high follow-through finish',
      ],
    },
    running: {
      name: 'Running',
      subtitle: 'Stance impact & toe-off propulsion',
      phases: [
        'Left foot initial contact',
        'Left midstance & propulsion',
        'Right foot initial contact',
        'Flight & swing recovery',
      ],
    },
    cycling: {
      name: 'Cycling',
      subtitle: 'Circular crank pedaling stroke',
      phases: [
        'Top dead center (L)',
        'Power downstroke phase',
        'Bottom dead center pull',
        'Upstroke recovery phase',
      ],
    },
    swimming: {
      name: 'Swim (Crawl)',
      subtitle: 'Freestyle high-elbow pull & 6-beat kick',
      phases: [
        'Hand entry & streamlined glide',
        'High-elbow catch & underwater pull',
        'Hip push-off & lateral breath',
        'Relaxed high-elbow air recovery',
      ],
    },
    breaststroke: {
      name: 'Swim (Breast)',
      subtitle: 'Symmetric outsweep, breath & whip-kick',
      phases: [
        'Streamlined horizontal glide',
        'Wide outsweep, insweep & breath lift',
        'Forward arm shoot & frog whip-kick',
        'Ankle snap & glide acceleration',
      ],
    },
    weightlifting: {
      name: 'Weightlifting',
      subtitle: 'Deep back squat with Olympic barbell',
      phases: [
        'Controlled eccentric descent',
        'Bottom hole full flexion',
        'Concentric drive out of hole',
        'Top lockout stabilization',
      ],
    },
    volleyball: {
      name: 'Volleyball',
      subtitle: 'Approach spike jump & landing',
      phases: [
        'Approach penultimate brake',
        'Arm swing & vertical takeoff',
        'Mid-air spike contact',
        'Dual-leg landing absorption',
      ],
    },
    rowing: {
      name: 'Rowing',
      subtitle: 'Catch, leg drive & handle finish',
      phases: [
        'Catch compression',
        'Explosive leg drive',
        'Trunk swing & arm draw',
        'Controlled slide recovery',
      ],
    },
    boxing: {
      name: 'Boxing',
      subtitle: 'Orthodox 1–2: lead jab & power right cross',
      phases: [
        'Lead left jab from high guard (rear hand on jaw)',
        'Jab retraction & weight transfer',
        'Rear forefoot pivot & right power cross',
        'Controlled return to high guard',
      ],
    },
  },
  kneeActivities: {
    walk: 'Walking',
    squat: 'Squat',
    run: 'Running',
    landing: 'Jump Landing',
    stairs: 'Stair Ascent',
    lachman: 'Lachman Test',
    bike: 'Cycle Ergometer',
    rowing: 'Rowing Ergometer',
  },
  kneeStructures: {
    femur: {
      name: 'Femur',
      clinicalNote: 'Distal condyles roll and translate posteriorly (up to 14 mm rollback) during deep flexion.',
    },
    tibia: {
      name: 'Tibia',
      clinicalNote: 'Bears primary axial load; executes ~11° external screw-home locking across 0°–25° extension.',
    },
    fibula: {
      name: 'Fibula',
      clinicalNote: 'Fibular head anchors the lateral collateral ligament (LCL) and biceps femoris tendon.',
    },
    patella: {
      name: 'Patella',
      clinicalNote: 'Increases quadriceps moment arm by 25–30%; peak trochlear compression occurs at 60°–110°.',
    },
    cartilage: {
      name: 'Articular Cartilage',
      clinicalNote: 'Low-friction hyaline layer (2–4 mm); vulnerable to high-impulse impacts and age thinning.',
    },
    medial_meniscus: {
      name: 'Medial Meniscus',
      clinicalNote: 'C-shaped fibrocartilage sharing ~55% of medial load; stressed heavily under varus alignment.',
    },
    lateral_meniscus: {
      name: 'Lateral Meniscus',
      clinicalNote: 'More mobile O-shaped meniscus; absorbs elevated lateral contact pressure during valgus.',
    },
    acl: {
      name: 'Anterior Cruciate Ligament (ACL)',
      clinicalNote: 'Restrains anterior tibial translation & internal rotation; peak injury risk at 10°–35° + valgus.',
    },
    pcl: {
      name: 'Posterior Cruciate Ligament (PCL)',
      clinicalNote: 'Primary restraint to posterior tibial translation; recruits progressively above 70° flexion.',
    },
    mcl: {
      name: 'Medial Collateral Ligament (MCL)',
      clinicalNote: 'Resists medial joint opening (valgus) and external tibial rotation.',
    },
    lcl: {
      name: 'Lateral Collateral Ligament (LCL)',
      clinicalNote: 'Resists lateral joint opening (varus) between lateral femoral epicondyle and fibular head.',
    },
    patellar_tendon: {
      name: 'Patellar Tendon',
      clinicalNote: 'Transmits quadriceps extensor force from inferior patellar pole to the tibial tuberosity.',
    },
    quad_tendon: {
      name: 'Quadriceps Tendon',
      clinicalNote: 'Wraps smoothly across the femoral trochlea in deep flexion, linking quadriceps to patella.',
    },
    quadriceps: {
      name: 'Quadriceps Femoris',
      clinicalNote: 'Primary knee extensor and eccentric shock absorber during landings and deep squats.',
    },
    hamstrings: {
      name: 'Hamstrings',
      clinicalNote: 'ACL agonist group: pulls tibia posteriorly to offload ACL strain during cutting and landing.',
    },
  },
  shoulderActivities: {
    abduction: 'Abduction 0°–175°',
    scaption: 'Scaption Plane',
    external_rotation: 'External Rotation',
    throwing: 'Throwing / Serve',
    overhead_press: 'Overhead Press',
    swimming_catch: 'Swimming Catch',
    apprehension: 'Apprehension Test',
  },
  shoulderStructures: {
    humerus: {
      name: 'Humerus',
      clinicalNote: 'Humeral head rotates and glides within the glenoid fossa; greater tuberosity passes beneath the acromial arch across 60°–120°.',
    },
    scapula: {
      name: 'Scapula (Acromion & Coracoid)',
      clinicalNote: 'Contributes ~1/3 of full arm elevation via upward rotation (2:1 rhythm) and posterior tilt to preserve subacromial clearance.',
    },
    glenoid: {
      name: 'Glenoid Cavity',
      clinicalNote: 'Shallow pear-shaped articular socket maximizing range of motion through dynamic rotator cuff compression.',
    },
    clavicle: {
      name: 'Clavicle',
      clinicalNote: 'Acts as a rigid lateral strut elevating 25°–30° during overhead motion via the sternoclavicular and AC joints.',
    },
    shoulder_cartilage: {
      name: 'Articular Cartilage',
      clinicalNote: 'Smooth hyaline lining of the humeral head and glenoid reducing friction across high-velocity overhead arcs.',
    },
    labrum: {
      name: 'Glenoid Labrum',
      clinicalNote: 'Fibrocartilaginous rim deepening the glenoid by ~50%; susceptible to peel-back stress in late-cocking throwing.',
    },
    supraspinatus: {
      name: 'Supraspinatus',
      clinicalNote: 'Initiates abduction and compresses humeral head; passes beneath the coracoacromial arch and is primary impingement site.',
    },
    infraspinatus: {
      name: 'Infraspinatus',
      clinicalNote: 'Primary external rotator and posterior cuff stabilizer decelerating the arm during throwing and tennis follow-through.',
    },
    subscapularis: {
      name: 'Subscapularis',
      clinicalNote: 'Largest cuff muscle: primary internal rotator and key dynamic anterior restraint against humeral translation.',
    },
    teres_minor: {
      name: 'Teres Minor',
      clinicalNote: 'Assists infraspinatus in external rotation at 90° abduction during overhead serving and throwing.',
    },
    biceps_tendon: {
      name: 'Long Head Biceps Tendon',
      clinicalNote: 'Anchors to superior glenoid labrum and turns down the bicipital groove, acting as a humeral head depressor.',
    },
    gh_ligaments: {
      name: 'Glenohumeral Ligaments',
      clinicalNote: 'Anterior-inferior capsular hammock (MGHL/IGHL) becoming taut in 90° abduction + external rotation (apprehension).',
    },
    cc_ligaments: {
      name: 'Coracoclavicular Ligaments',
      clinicalNote: 'Conoid and trapezoid ligaments couple scapular upward rotation to clavicular elevation.',
    },
    deltoid: {
      name: 'Deltoid',
      clinicalNote: 'Prime mover for abduction and flexion; its superior shear vector must be balanced by rotator cuff compression.',
    },
    pectoralis: {
      name: 'Pectoralis Major',
      clinicalNote: 'Powerful horizontal adductor and internal rotator driving overhead acceleration, punches, and swimming pull.',
    },
  },
};

export function getTranslations(lang: Lang): TranslationPack {
  return lang === 'ru' ? RU : EN;
}
