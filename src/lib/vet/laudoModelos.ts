// Modelos de laudo veterinário por exame: texto-padrão de exame normal, em [colchetes] o que o veterinário completa.
// Entram no editor do documento "Laudo / Relatório Veterinário" (texto puro; parágrafos separados por linha em branco).
// São ponto de partida: quem assina é o médico veterinário responsável.

export interface LaudoVetModelo { id: string; label: string; texto: string }

const CAB = 'Paciente: [nome do animal] · Espécie: [espécie] · Raça: [raça] · Sexo: [sexo] · Idade: [idade] · Peso: [peso] kg\n\nTutor(a): [nome do tutor]\n\nSolicitante: [médico(a) veterinário(a) solicitante] · Data do exame: [data]'
const ASS = 'Local e data: [cidade], [data].\n\nMédico(a) veterinário(a) responsável: ______________________________ CRMV: [número]'

export const LAUDO_VET_MODELOS: LaudoVetModelo[] = [
  {
    id: 'us_abdominal',
    label: 'Ultrassonografia abdominal',
    texto: `LAUDO ULTRASSONOGRÁFICO ABDOMINAL\n\n${CAB}\n\nTécnica: exame realizado com transdutor [convexo / microconvexo / linear], com o animal em decúbito [dorsal / lateral], após tricotomia ampla e jejum de [horas] horas. Contenção: [nenhuma / sedação — fármaco].\n\nFígado: dimensões [normais], contornos regulares, ecotextura homogênea, vasos hepáticos sem alterações.\n\nVesícula biliar: repleção adequada, paredes finas, conteúdo anecoico, sem cálculos ou sedimento. Ductos biliares sem dilatação.\n\nBaço: dimensões normais, contornos regulares, ecotextura homogênea.\n\nRins: topografia e dimensões normais (direito [__] cm; esquerdo [__] cm), relação corticomedular preservada, sem dilatação de pelve, cálculos ou massas.\n\nBexiga: repleção [adequada], paredes finas e regulares, conteúdo anecoico, sem cálculos ou massas.\n\nEstômago e alças intestinais: parede com espessura e estratificação preservadas, peristaltismo presente, conteúdo [gasoso / líquido / alimentar].\n\nPâncreas: [visibilizado / sem alterações / avaliação limitada por gases].\n\nAdrenais: dimensões e contornos normais.\n\nÚtero / próstata: [sem alterações / descrever].\n\nLinfonodos abdominais: sem linfonodomegalia. Ausência de líquido livre na cavidade.\n\nConclusão: exame ultrassonográfico abdominal sem alterações significativas. [Ou descrever achados e diagnósticos diferenciais.]\n\nRecomendações: [correlacionar com o quadro clínico e exames laboratoriais; retorno / controle].\n\n${ASS}`,
  },
  {
    id: 'us_gestacao',
    label: 'Ultrassonografia gestacional',
    texto: `LAUDO ULTRASSONOGRÁFICO GESTACIONAL\n\n${CAB}\n\nTécnica: exame abdominal com transdutor [convexo / microconvexo], tricotomia ampla.\n\nData do acasalamento / cobertura: [data] · Idade gestacional estimada: [__] dias.\n\nÚtero gravídico com [número] vesículas gestacionais / fetos. Batimentos cardíacos fetais presentes: [__] bpm (referência cão: 180 a 240 bpm; gato: 200 a 260 bpm). Movimentos fetais [presentes].\n\nBiometria fetal: diâmetro biparietal [__] mm; diâmetro corporal [__] mm. Estimativa do parto: [data prevista].\n\nPlacenta: sem alterações. Líquido fetal: normal. Sem sinais de sofrimento fetal ao exame.\n\nConclusão: gestação [única / múltipla] com [número] fetos viáveis, idade gestacional compatível com [__] dias.\n\n${ASS}`,
  },
  {
    id: 'eco',
    label: 'Ecocardiograma',
    texto: `LAUDO ECOCARDIOGRÁFICO\n\n${CAB}\n\nTécnica: ecocardiograma transtorácico bidimensional, modo M e Doppler (pulsado, contínuo e colorido), em decúbito lateral [direito / esquerdo]. Frequência cardíaca durante o exame: [__] bpm. Ritmo: [sinusal].\n\nVentrículo esquerdo: diâmetro diastólico [__] mm, sistólico [__] mm; septo [__] mm; parede livre [__] mm; fração de encurtamento [__]%; fração de ejeção [__]%.\n\nÁtrio esquerdo: relação AE/Ao [__] (referência: até 1,6).\n\nVentrículo e átrio direitos: [dimensões normais].\n\nValvas: mitral [sem alterações / espessada / com regurgitação — grau]; tricúspide [__]; aórtica [__]; pulmonar [__].\n\nFluxos: velocidade aórtica [__] m/s; velocidade pulmonar [__] m/s.\n\nPericárdio: sem derrame.\n\nConclusão: [estudo ecocardiográfico sem alterações significativas / descrever cardiopatia, classificação ACVIM quando aplicável].\n\nRecomendações: [medicação, reavaliação em __ meses].\n\n${ASS}`,
  },
  {
    id: 'rx_torax',
    label: 'Radiografia de tórax',
    texto: `LAUDO RADIOGRÁFICO DE TÓRAX\n\n${CAB}\n\nProjeções: [laterolateral direita, laterolateral esquerda e ventrodorsal / dorsoventral].\n\nSilhueta cardíaca: dimensões [normais] (VHS [__] vértebras; referência cão: 8,7 a 10,7).\n\nCampos pulmonares: padrão [normal / broncointersticial / alveolar], sem nódulos ou massas.\n\nTraqueia: trajeto e calibre normais. Brônquios principais sem alterações.\n\nPleura e espaço pleural: sem efusão ou pneumotórax.\n\nMediastino: sem alterações. Esôfago: sem dilatação ou corpo estranho.\n\nDiafragma: contornos regulares. Estruturas ósseas visibilizadas: sem alterações.\n\nConclusão: estudo radiográfico do tórax sem alterações significativas. [Ou descrever achados.]\n\n${ASS}`,
  },
  {
    id: 'rx_osteo',
    label: 'Radiografia ortopédica',
    texto: `LAUDO RADIOGRÁFICO ORTOPÉDICO\n\n${CAB}\n\nRegião examinada: [região / articulação / membro]. Projeções: [__].\n\nOssos: densidade óssea preservada, contornos regulares, sem fraturas, lises ou reação periosteal.\n\nArticulações: espaço articular [preservado], congruência articular mantida, sem osteófitos, esclerose subcondral ou derrame evidente.\n\nPartes moles: [sem aumento de volume / descrever].\n\nQuadril (quando aplicável): ângulo de Norberg [__]°; classificação [__].\n\nConclusão: estudo radiográfico da região sem alterações significativas. [Ou descrever achados.]\n\nRecomendações: [exames complementares / acompanhamento].\n\n${ASS}`,
  },
  {
    id: 'ecg',
    label: 'Eletrocardiograma',
    texto: `LAUDO ELETROCARDIOGRÁFICO\n\n${CAB}\n\nTécnica: ECG em [__] derivações, velocidade [50 mm/s], sensibilidade [10 mm/mV], decúbito lateral direito.\n\nFrequência cardíaca: [__] bpm. Ritmo: [sinusal regular / arritmia sinusal respiratória / outro].\n\nOnda P: [__] ms / [__] mV. Intervalo PR: [__] ms. Complexo QRS: [__] ms / R: [__] mV. Intervalo QT: [__] ms. Eixo elétrico médio: [__]°.\n\nConclusão: [traçado eletrocardiográfico dentro dos padrões de normalidade / descrever arritmia ou alteração de condução].\n\n${ASS}`,
  },
]

export function findLaudoVetModelo(id: string): LaudoVetModelo | undefined {
  return LAUDO_VET_MODELOS.find(m => m.id === id)
}
