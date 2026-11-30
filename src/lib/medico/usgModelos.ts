// Modelos de laudo de ultrassonografia: texto-padrão "normal" por tipo de exame, para o profissional
// editar só o que mudou. Preenche os campos Técnica, Achados e Conclusão da ficha (e-tecnica, e-achados, e-conclusao).
// Os textos são ponto de partida: o laudo final é sempre de responsabilidade do médico que assina.

export interface UsgModelo {
  id: string
  label: string
  tecnica: string
  achados: string
  conclusao: string
}

export const USG_MODELOS: UsgModelo[] = [
  {
    id: 'abdome_total',
    label: 'Abdome total',
    tecnica: 'Exame realizado com transdutor convexo multifrequencial, em jejum.',
    achados:
      'Fígado de dimensões, contornos e ecotextura normais, sem lesões focais. Vias biliares intra e extra-hepáticas sem dilatação. Vesícula biliar normodistendida, paredes finas, sem cálculos. Pâncreas visualizado com dimensões e ecotextura normais. Baço de dimensões e ecotextura normais. Rins tópicos, de dimensões e contornos normais, sem cálculos ou dilatação das vias excretoras. Aorta abdominal de calibre normal. Bexiga com repleção adequada, paredes finas, conteúdo anecoico. Ausência de líquido livre na cavidade.',
    conclusao: 'Exame ultrassonográfico do abdome total sem alterações significativas.',
  },
  {
    id: 'abdome_superior',
    label: 'Abdome superior',
    tecnica: 'Exame realizado com transdutor convexo, em jejum.',
    achados:
      'Fígado de dimensões, contornos e ecotextura normais, sem lesões focais. Vias biliares sem dilatação. Vesícula biliar normodistendida, paredes finas, sem cálculos. Pâncreas e baço sem alterações. Ausência de líquido livre.',
    conclusao: 'Exame ultrassonográfico do abdome superior sem alterações significativas.',
  },
  {
    id: 'rins_vias',
    label: 'Rins e vias urinárias',
    tecnica: 'Exame realizado com transdutor convexo, com bexiga com boa repleção.',
    achados:
      'Rins tópicos, de dimensões, contornos e ecotextura normais, boa relação corticomedular, sem cálculos ou dilatação das vias excretoras. Bexiga com repleção adequada, paredes finas e regulares, conteúdo anecoico. Resíduo pós-miccional não significativo.',
    conclusao: 'Exame ultrassonográfico dos rins e vias urinárias sem alterações significativas.',
  },
  {
    id: 'prostata',
    label: 'Próstata (via abdominal)',
    tecnica: 'Exame realizado por via abdominal, com bexiga com boa repleção.',
    achados:
      'Próstata de contornos regulares, ecotextura homogênea e dimensões normais. Bexiga com paredes finas, sem cálculos ou lesões. Resíduo pós-miccional não significativo.',
    conclusao: 'Exame ultrassonográfico da próstata sem alterações significativas. Volume prostático: ___ cm³.',
  },
  {
    id: 'pelvico',
    label: 'Pélvica (abdominal)',
    tecnica: 'Exame realizado por via abdominal, com bexiga com boa repleção.',
    achados:
      'Útero em anteversoflexão, de contornos regulares, ecotextura miometrial homogênea e dimensões normais. Eco endometrial linear, espessura ___ mm. Ovários de dimensões e ecotextura normais. Ausência de massas anexiais ou líquido livre no fundo de saco.',
    conclusao: 'Exame ultrassonográfico pélvico sem alterações significativas.',
  },
  {
    id: 'transvaginal',
    label: 'Transvaginal',
    tecnica: 'Exame realizado por via transvaginal, com transdutor endocavitário, após esvaziamento vesical.',
    achados:
      'Útero em ___, de contornos regulares, ecotextura miometrial homogênea. Dimensões: ___ x ___ x ___ cm; volume ___ cm³. Endométrio linear, regular, espessura ___ mm. Ovário direito: ___ x ___ x ___ cm; volume ___ cm³. Ovário esquerdo: ___ x ___ x ___ cm; volume ___ cm³. Ausência de massas anexiais. Fundo de saco sem líquido livre.',
    conclusao: 'Exame ultrassonográfico transvaginal sem alterações significativas.',
  },
  {
    id: 'obstetrico_1tri',
    label: 'Obstétrico 1º trimestre',
    tecnica: 'Exame realizado por via abdominal e/ou transvaginal.',
    achados:
      'Gestação tópica, única, com embrião/feto vivo. Batimentos cardíacos presentes: ___ bpm. Comprimento cabeça-nádega (CCN): ___ mm, compatível com ___ semanas e ___ dias. Saco gestacional de contornos regulares. Vesícula vitelínica sem alterações. Colo uterino fechado. Ausência de descolamento ovular ou hematoma.',
    conclusao: 'Gestação tópica, única, com embrião/feto vivo. Idade gestacional ultrassonográfica de ___ semanas e ___ dias. DPP ultrassonográfica: ___.',
  },
  {
    id: 'obstetrico',
    label: 'Obstétrico (2º e 3º trimestre)',
    tecnica: 'Exame realizado por via abdominal com transdutor convexo.',
    achados:
      'Gestação única, tópica, feto vivo, apresentação ___, situação ___. Batimentos cardiofetais presentes e rítmicos: ___ bpm. Movimentos corpóreos fetais presentes. Biometria: DBP ___ mm; CC ___ mm; CA ___ mm; CF ___ mm. Peso fetal estimado: ___ g (percentil ___). Placenta de inserção ___, grau ___, sem anormalidades. Líquido amniótico em volume normal (ILA ___ cm). Cordão umbilical com três vasos. Colo uterino com ___ mm.',
    conclusao: 'Gestação única, tópica, feto vivo, biometria compatível com ___ semanas e ___ dias. Peso fetal estimado ___ g. DPP: ___.',
  },
  {
    id: 'tireoide',
    label: 'Tireoide',
    tecnica: 'Exame realizado com transdutor linear de alta frequência.',
    achados:
      'Tireoide tópica, de contornos regulares, dimensões normais e ecotextura homogênea. Lobo direito: ___ x ___ x ___ cm. Lobo esquerdo: ___ x ___ x ___ cm. Istmo: ___ mm. Volume total: ___ cm³. Ausência de nódulos ou cistos. Vascularização ao Doppler dentro da normalidade. Ausência de linfonodomegalias cervicais.',
    conclusao: 'Exame ultrassonográfico da tireoide sem alterações significativas.',
  },
  {
    id: 'mamas',
    label: 'Mamas',
    tecnica: 'Exame realizado com transdutor linear de alta frequência.',
    achados:
      'Parênquima mamário com ecotextura habitual para a idade, sem nódulos, cistos ou áreas de distorção arquitetural. Ductos sem dilatação. Pele e tecido subcutâneo sem alterações. Regiões axilares sem linfonodomegalias.',
    conclusao: 'Exame ultrassonográfico das mamas sem alterações significativas. Classificação BI-RADS: ___.',
  },
  {
    id: 'partes_moles',
    label: 'Partes moles',
    tecnica: 'Exame realizado com transdutor linear de alta frequência.',
    achados:
      'Região avaliada: ___. Pele e tecido subcutâneo de espessura e ecogenicidade normais. Planos musculares e fasciais preservados. Ausência de coleções, nódulos ou coleções líquidas.',
    conclusao: 'Exame ultrassonográfico de partes moles sem alterações significativas.',
  },
  {
    id: 'musculoesqueletico',
    label: 'Articular / musculoesquelético',
    tecnica: 'Exame realizado com transdutor linear de alta frequência, com avaliação estática e dinâmica.',
    achados:
      'Articulação avaliada: ___. Tendões com espessura e ecotextura fibrilar preservadas, sem rupturas. Ausência de derrame articular ou sinovite. Superfícies ósseas regulares. Bursas sem distensão.',
    conclusao: 'Exame ultrassonográfico da região sem alterações significativas.',
  },
  {
    id: 'doppler_venoso_mmii',
    label: 'Doppler venoso de membros inferiores',
    tecnica: 'Exame realizado com transdutor linear e convexo, com Doppler colorido e espectral.',
    achados:
      'Veias do sistema venoso profundo pérvias, compressíveis, com fluxo fásico e respiratório e coaptação valvular preservada. Veias safenas magna e parva de calibre normal, sem refluxo. Ausência de sinais de trombose.',
    conclusao: 'Estudo Doppler venoso dos membros inferiores sem sinais de trombose venosa profunda ou insuficiência venosa.',
  },
  {
    id: 'doppler_carotidas',
    label: 'Doppler de carótidas e vertebrais',
    tecnica: 'Exame realizado com transdutor linear, com Doppler colorido e espectral.',
    achados:
      'Artérias carótidas comuns, bulbos e carótidas internas e externas com espessura mediointimal ___ mm, sem placas ateromatosas significativas. Velocidades de fluxo dentro dos limites da normalidade. Artérias vertebrais com fluxo anterógrado.',
    conclusao: 'Estudo Doppler das artérias carótidas e vertebrais sem estenoses hemodinamicamente significativas.',
  },
  {
    id: 'bolsa_escrotal',
    label: 'Bolsa escrotal',
    tecnica: 'Exame realizado com transdutor linear de alta frequência, com Doppler colorido.',
    achados:
      'Testículos tópicos, de dimensões, contornos e ecotextura normais. Direito: ___ cm³. Esquerdo: ___ cm³. Epidídimos sem alterações. Fluxo vascular testicular preservado e simétrico. Ausência de varicocele ou hidrocele significativas.',
    conclusao: 'Exame ultrassonográfico da bolsa escrotal sem alterações significativas.',
  },
]

export function findUsgModelo(id: string): UsgModelo | undefined {
  return USG_MODELOS.find(m => m.id === id)
}

type Campos = { 'e-tecnica'?: string; 'e-achados'?: string; 'e-conclusao'?: string }

/** Aplica o modelo nos três campos. Se algum já tem texto, devolve `conflito: true` para a tela pedir confirmação. */
export function aplicarUsgModelo(m: UsgModelo, atual: Campos): { campos: Required<Campos>; conflito: boolean } {
  const conflito = Boolean(atual['e-tecnica']?.trim() || atual['e-achados']?.trim() || atual['e-conclusao']?.trim())
  return { campos: { 'e-tecnica': m.tecnica, 'e-achados': m.achados, 'e-conclusao': m.conclusao }, conflito }
}

/** Orientações de preparo entregues ao paciente por tipo de exame (ponto de partida: cada serviço ajusta o protocolo). */
export const USG_PREPARO: Record<string, string> = {
  abdome_total: 'Jejum de 6 a 8 horas (pode tomar água). Evite alimentos que causam gases no dia anterior. Para avaliar a bexiga, chegue com ela cheia: beba 4 copos de água 1 hora antes e não urine.',
  abdome_superior: 'Jejum de 6 a 8 horas (pode tomar água). Evite alimentos que causam gases no dia anterior.',
  rins_vias: 'Beba 4 copos de água cerca de 1 hora antes do exame e não urine até ser examinado(a). Jejum não é necessário.',
  prostata: 'Beba 4 copos de água cerca de 1 hora antes e não urine até o exame, com a bexiga cheia.',
  pelvico: 'Beba 4 copos de água cerca de 1 hora antes e não urine até o exame, com a bexiga cheia.',
  transvaginal: 'Não é preciso jejum. Esvazie a bexiga antes do exame. Traga a data da última menstruação.',
  obstetrico_1tri: 'Até a 10ª semana, o exame pode ser feito com a bexiga cheia (beba 4 copos de água 1 hora antes). Traga a data da última menstruação e ultrassons anteriores.',
  obstetrico: 'Não é preciso preparo especial. Traga o cartão de pré-natal e ultrassons anteriores.',
  tireoide: 'Sem preparo. Evite colar, gola alta ou lenço no pescoço.',
  mamas: 'Sem preparo. Evite cremes ou talco nas mamas no dia. Traga exames de mama anteriores.',
  partes_moles: 'Sem preparo. Traga exames anteriores da região.',
  musculoesqueletico: 'Sem preparo. Use roupa que deixe a região fácil de examinar e traga exames anteriores.',
  doppler_venoso_mmii: 'Sem preparo. Use roupa que deixe as pernas expostas.',
  doppler_carotidas: 'Sem preparo. Evite colar e gola alta.',
  bolsa_escrotal: 'Sem preparo. Traga exames anteriores.',
}
