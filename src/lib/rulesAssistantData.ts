import { FuelType, OperatingSite, Vehicle, VehicleCategory } from '../types/fleet';

export interface CountryRulesProfile {
  key: string;
  label: string;
  emergenzaUnica: string;
  numeriUtili: string[];
  regoleGuasto: string[];
  regoleSinistro: string[];
  dotazioniObbligatorie: string[];
  documentiRichiesti: string[];
}

export const COUNTRY_PROFILES: CountryRulesProfile[] = [
  {
    key: 'italia',
    label: 'Italia',
    emergenzaUnica: '112',
    numeriUtili: ['112 Numero Unico Emergenze', '113 Polizia / 118 Soccorso Sanitario', '803.116 ACI Soccorso Stradale'],
    regoleGuasto: [
      'Attiva subito le quattro frecce e accosta fuori dalla carreggiata in posizione sicura.',
      'Indossa il giubbotto ad alta visibilità prima di scendere dal veicolo.',
      'Posiziona il triangolo ad almeno 50 m (100 m in autostrada o scarsa visibilità).',
      'Fai scendere gli occupanti e attendi dietro il guard-rail lato destro.',
      'Contatta il referente flotte aziendale e segnala il guasto su FLITCO.',
    ],
    regoleSinistro: [
      'Metti in sicurezza la zona e verifica subito se ci sono feriti; in tal caso chiama il 112.',
      'Non spostare i veicoli se ci sono feriti o disaccordo grave sulla dinamica.',
      'Scatta foto panoramiche, danni di entrambi i mezzi, targhe, segnaletica e posizione su strada.',
      'Compila il modulo CAI/CID (Constatazione Amichevole) in doppia copia firmata da entrambi.',
      'Raccogli dati della controparte e di eventuali testimoni prima di ripartire.',
      'Invia segnalazione su FLITCO e trasmetti il modulo all’ufficio entro 24 ore.',
    ],
    dotazioniObbligatorie: [
      'Giubbotto catarifrangente ad alta visibilità',
      'Triangolo di emergenza omologato',
      'Catene da neve o pneumatici invernali (periodo 15 nov – 15 apr dove previsto)',
    ],
    documentiRichiesti: [
      'Carta di circolazione / Documento Unico in originale',
      'Certificato di assicurazione RCA (cartaceo o digitale)',
      'Revisione ministeriale in corso di validità',
      'Modulo blu CAI/CID (2 copie) e penna',
      'Patente di guida valida del conducente e lettera di affidamento mezzo (se richiesta)',
    ],
  },
  {
    key: 'svizzera',
    label: 'Svizzera',
    emergenzaUnica: '112 / 117',
    numeriUtili: ['117 Polizia', '144 Ambulanza', '118 Pompieri', '140 TCS Soccorso'],
    regoleGuasto: [
      'Accosta nella corsia di emergenza o piazzola, accendi le quattro frecce e indossa il gilet.',
      'Posiziona il triangolo a circa 50 m (almeno 100 m su strade veloci e autostrade).',
      'In autostrada usa le colonnine SOS se disponibili e resta dietro le barriere.',
      'Avvisa il responsabile flotte per autorizzazione soccorso locale e rientro.',
    ],
    regoleSinistro: [
      'In presenza di feriti o danni ingenti chiama immediatamente la polizia (117).',
      'Non firmare dichiarazioni di colpa in lingua non compresa; compila il rapporto europeo.',
      'Fotografa targhe, posizione dei veicoli, danni e cartelli stradali prima di liberare la carreggiata.',
      'Segnala il sinistro su FLITCO con allegato foto e copia del verbale se redatto.',
    ],
    dotazioniObbligatorie: [
      'Triangolo di emergenza omologato (obbligatorio in abitacolo)',
      'Vignetta autostradale svizzera valida per l’anno in corso',
      'Gilet ad alta visibilità consigliato per tutti i passeggeri',
    ],
    documentiRichiesti: [
      'Carta di circolazione originale del veicolo',
      'Assicurazione RCA e Carta Verde (se richiesta dal contratto)',
      'Patente di guida europea in corso di validità',
      'Modulo europeo di constatazione amichevole',
      'Delega scritta aziendale per utilizzo veicolo oltreconfine',
    ],
  },
  {
    key: 'francia',
    label: 'Francia',
    emergenzaUnica: '112',
    numeriUtili: ['112 Emergenze UE', '15 SAMU / 17 Polizia', '18 Pompieri'],
    regoleGuasto: [
      'Indossa il giubbotto ad alta visibilità (obbligatorio a bordo) e accendi le frecce di emergenza.',
      'Posiziona il triangolo ad almeno 30 m se sicuro (mai camminare a lungo in autostrada).',
      'Sulle autostrade francesi utilizza le colonnine arancioni per il soccorso autorizzato.',
      'Apri una segnalazione guasto in FLITCO prima di autorizzare riparazioni.',
    ],
    regoleSinistro: [
      'Metti in sicurezza la zona e chiama il 112 se ci sono feriti o blocco pericoloso.',
      'Compila il Constat Amiable europeo in entrambe le copie con dati assicurativi completi.',
      'Fotografa i veicoli, eventuali segni di frenata, targhe e contatti dei testimoni.',
      'Trasmetti copia leggibile all’ufficio flotte entro 24 ore.',
    ],
    dotazioniObbligatorie: [
      'Giubbotto ad alta visibilità CE (in abitacolo)',
      'Triangolo di emergenza omologato',
      'Contrassegno ambientale Crit’Air nelle zone a traffico limitato (ZFE)',
    ],
    documentiRichiesti: [
      'Libretto di circolazione originale',
      'Certificato assicurativo RCA',
      'Patente di guida in corso di validità',
      'Modulo europeo di constatazione amichevole',
      'Lettera di incarico/autorizzazione guida aziendale',
    ],
  },
  {
    key: 'germania',
    label: 'Germania',
    emergenzaUnica: '112',
    numeriUtili: ['112 Pompieri / Soccorso', '110 Polizia', 'ADAC 089 22 22 22'],
    regoleGuasto: [
      'Sposta il veicolo sul margine destro, attiva le quattro frecce e indossa il giubbotto.',
      'Posiziona il triangolo a ~100 m su extraurbano e fino a 150–200 m in autostrada.',
      'Tieni tutti gli occupanti dietro il guard-rail e chiama l’assistenza.',
      'Notifica il referente flotte e attendi conferma per l’officina convenzionata.',
    ],
    regoleSinistro: [
      'Per feriti, danni elevati o disaccordo è prassi coinvolgere subito la polizia (110).',
      'Scatta foto complete e annota targa, nome, assicurazione e numero di polizza della controparte.',
      'Compila il modulo europeo (Unfallbericht) senza sottoscrivere ammissioni incerte.',
      'Registra l’evento su FLITCO allegando eventuale numero di protocollo della polizia.',
    ],
    dotazioniObbligatorie: [
      'Giubbotto alta visibilità (EN ISO 20471)',
      'Triangolo di emergenza',
      'Cassetta di pronto soccorso conforme DIN 13164',
    ],
    documentiRichiesti: [
      'Carta di circolazione originale',
      'Polizza assicurativa RCA e eventuale bollino ambientale (Umweltplakette)',
      'Patente di guida valida',
      'Modulo europeo sinistri',
      'Autorizzazione aziendale alla guida all’estero',
    ],
  },
  {
    key: 'austria',
    label: 'Austria',
    emergenzaUnica: '112',
    numeriUtili: ['112 Emergenze UE', '133 Polizia', '144 Soccorso Sanitario', '120 ÖAMTC'],
    regoleGuasto: [
      'Indossa il giubbotto ad alta visibilità ÖNORM prima di scendere su strada o autostrada.',
      'Posiziona il triangolo di emergenza a distanza adeguata (almeno 150 m in autostrada).',
      'Verifica presenza di vignetta digitale/adesiva per eventuali traini o tratte alternative.',
      'Apri una segnalazione guasto in FLITCO e contatta il referente.',
    ],
    regoleSinistro: [
      'In caso di feriti chiama subito il 112/133; la polizia redige il verbale obbligatorio.',
      'Compila il modulo europeo (Europäischer Unfallbericht) con tutte le firme e la dinamica.',
      'Scatta foto nitide di danni, targhe e segnaletica e raccogli i testimoni.',
      'Invia la documentazione all’ufficio flotte entro 24 ore.',
    ],
    dotazioniObbligatorie: [
      'Giubbotto catarifrangente (EN ISO 20471)',
      'Triangolo di emergenza',
      'Kit di pronto soccorso sigillato',
      'Vignetta autostradale austriaca valida',
    ],
    documentiRichiesti: [
      'Carta di circolazione originale',
      'Certificato assicurazione RCA',
      'Patente di guida valida',
      'Modulo europeo sinistri',
      'Lettera di delega aziendale per l’estero',
    ],
  },
  {
    key: 'spagna',
    label: 'Spagna',
    emergenzaUnica: '112',
    numeriUtili: ['112 Emergenze UE', '091 / 062 Polizia e Guardia Civil'],
    regoleGuasto: [
      'Attiva le quattro frecce, accosta fuori carreggiata e indossa il giubbotto prima di uscire.',
      'Utilizza il dispositivo luminoso V-16 se presente sul veicolo o i triangoli di emergenza previsti.',
      'Non sostare sulla carreggiata; avvisa subito il soccorso stradale e il referente flotte.',
    ],
    regoleSinistro: [
      'Chiama il 112 se ci sono feriti o ostruzioni gravi al traffico.',
      'Compila il Parte Amistoso europeo con disegno della dinamica e firme leggibili.',
      'Fotografa targhe, documenti controparte, danni e punto di impatto.',
      'Apri segnalazione in FLITCO e invia il modulo all’amministrazione.',
    ],
    dotazioniObbligatorie: [
      'Giubbotto ad alta visibilità',
      'Luce di emergenza V-16 omologata / triangoli di segnalazione',
      'Ruota di scorta o kit riparazione pneumatici',
    ],
    documentiRichiesti: [
      'Carta di circolazione originale',
      'Certificato assicurazione RCA',
      'Patente di guida valida',
      'Modulo europeo di constatazione amichevole',
      'Autorizzazione aziendale alla guida all’estero',
    ],
  },
  {
    key: 'ue',
    label: 'Estero / UE generico',
    emergenzaUnica: '112',
    numeriUtili: ['112 Numero Unico Europeo Emergenze'],
    regoleGuasto: [
      'Ferma il veicolo in luogo sicuro, accendi le quattro frecce e indossa il giubbotto ad alta visibilità.',
      'Posiziona il triangolo a distanza sicura e metti in sicurezza i passeggeri fuori dalla carreggiata.',
      'Contatta il referente flotte prima di autorizzare traini o interventi non urgenti.',
    ],
    regoleSinistro: [
      'Chiama il 112 in presenza di feriti o disaccordo grave e richiedi un rapporto delle autorità.',
      'Compila sempre il modulo europeo di constatazione amichevole senza firmare testi incomprensibili.',
      'Fotografa scena, targhe, danni e polizze assicurative prima di ripartire.',
      'Comunica subito l’accaduto all’ufficio flotte tramite FLITCO.',
    ],
    dotazioniObbligatorie: [
      'Giubbotto ad alta visibilità per conducente (consigliato per ogni passeggero)',
      'Triangolo di emergenza omologato',
      'Kit di pronto soccorso (obbligatorio in molti Paesi UE)',
    ],
    documentiRichiesti: [
      'Carta di circolazione originale',
      'Certificato assicurazione RCA e Carta Verde internazionale',
      'Patente di guida europea valida',
      'Modulo europeo constatazione amichevole',
      'Lettera aziendale di autorizzazione alla guida all’estero',
    ],
  },
];

export function resolveCountryProfile(paeseRaw?: string | null): CountryRulesProfile {
  const norm = (paeseRaw || 'Italia').trim().toLowerCase();
  if (!norm || norm.includes('ital') || norm === 'it') return COUNTRY_PROFILES[0];
  if (norm.includes('svizz') || norm.includes('swiss') || norm === 'ch') return COUNTRY_PROFILES[1];
  if (norm.includes('franc') || norm === 'fr') return COUNTRY_PROFILES[2];
  if (norm.includes('germ') || norm.includes('deuts') || norm === 'de') return COUNTRY_PROFILES[3];
  if (norm.includes('austr') || norm === 'at') return COUNTRY_PROFILES[4];
  if (norm.includes('spagn') || norm.includes('spain') || norm === 'es') return COUNTRY_PROFILES[5];
  return COUNTRY_PROFILES[6];
}

export function getFuelSpecificGuidance(alimentazione?: FuelType): { title: string; notes: string[] } | null {
  switch (alimentazione) {
    case 'Elettrica':
    case 'Plug-in Hybrid':
      return {
        title: `Attenzioni specifiche ${alimentazione} (alta tensione)`,
        notes: [
          'In caso di urto violento o fumo dal pianale, allontanati subito e informa il 112 che si tratta di un veicolo ad alta tensione.',
          'Non toccare mai cavi arancioni danneggiati o la presa di ricarica se bagnata/deformata.',
          'In caso di fermo per guasto, evita il traino con ruote motrici a terra: richiedi carro attrezzi a pianale.',
        ],
      };
    case 'GPL':
    case 'Metano':
      return {
        title: `Attenzioni specifiche ${alimentazione} (impianto gas)`,
        notes: [
          'Se avverti odore di gas o sibili, spegni il quadro, allontanati e non usare fiamme o cellulari vicino al veicolo.',
          'Comunica ai soccorritori (112) la presenza del serbatoio GPL/Metano.',
          'Per parcheggi sotterranei o traghetti verifica sempre le limitazioni di accesso previste dalla segnaletica.',
        ],
      };
    case 'Diesel':
      return {
        title: 'Note rapide Diesel / AdBlue',
        notes: [
          'In caso di spia AdBlue o avviso avviamento residuo, avvisa subito la sede per rifornimento prima dello stop.',
          'Non spegnere bruscamente dopo lunghi tratti in autostrada se la ventola di rigenerazione DPF è attiva.',
        ],
      };
    default:
      return null;
  }
}

export function getCategorySpecificGuidance(categoria?: VehicleCategory): { title: string; notes: string[] } | null {
  if (categoria === 'Furgone' || categoria === 'Van' || categoria === 'Furgoncino') {
    return {
      title: `Note operative veicolo commerciale (${categoria})`,
      notes: [
        'In caso di incidente o frenata d’emergenza, verifica la stabilità del carico prima di aprire il portellone posteriore.',
        'Controlla altezza e ingombro laterale in garage, sottopassi e cantieri; porta sempre con te la copia della delega di guida.',
        'In caso di fermo su strada, segnala chiaramente la sagoma posteriore del mezzo.',
      ],
    };
  }
  return null;
}

export function getVehicleCountry(
  vehicle?: Vehicle | null,
  operatingSites: OperatingSite[] = [],
): string {
  if (!vehicle) return 'Italia';
  if (vehicle.sedeId) {
    const byId = operatingSites.find((s) => s.id === vehicle.sedeId);
    if (byId?.paese) return byId.paese;
  }
  const byName = operatingSites.find(
    (s) => s.nome.trim().toLowerCase() === (vehicle.sede || '').trim().toLowerCase(),
  );
  return byName?.paese || 'Italia';
}

export interface OnSceneChecklistItem {
  key: string;
  label: string;
  placeholder: string;
}

export const ON_SCENE_CHECKLIST_FIELDS: OnSceneChecklistItem[] = [
  { key: 'dataOra', label: 'Data e ora evento', placeholder: 'es. 23/12/2026 14:30' },
  { key: 'luogo', label: 'Luogo / Via / Km autostrada', placeholder: 'es. A4 km 128 dir. Milano' },
  { key: 'targaControparte', label: 'Targa e modello controparte', placeholder: 'es. AB 123 CD · VW Golf' },
  { key: 'assicurazioneControparte', label: 'Compagnia / n. polizza controparte', placeholder: 'es. Generali · POL 123456' },
  { key: 'conducenteControparte', label: 'Nome e telefono controparte', placeholder: 'es. Nome Cognome · 333...' },
  { key: 'feriti', label: 'Feriti / intervento autorità', placeholder: 'es. Nessun ferito / Polizia Stradale' },
  { key: 'testimoni', label: 'Testimoni (nome e recapito)', placeholder: 'es. Nessuno / dati testimone' },
  { key: 'danniFoto', label: 'Danni visibili e foto scattate', placeholder: 'es. Paraurti ant. sx, 4 foto + CAI' },
];
