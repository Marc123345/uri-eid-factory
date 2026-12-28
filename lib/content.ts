// Copy restates what E.I.D's own website says about each process; "In this bay" names the equipment modelled.
export const BAY_X = [-21, -14, -7, 0, 10.5, 19.3, 22.4];
export const AISLE_Z = 3.2;

export interface Department { id: string; name: string; body: string; bay: string }

export const DEPARTMENTS: Department[] = [
  {
    id: 'crushing',
    name: 'Crushing & Tumbling',
    body: "Raw diamond is crushed in E.I.D's own mills, to dictate shape and size. Sharp, free-cutting grains for some grades, blocky, strong crystals for others. In addition, natural grit can be tumbled for rotary applications.",
    bay: 'Ball mills, tumbling barrels',
  },
  {
    id: 'cleaning',
    name: 'Chemical Cleaning',
    body: 'Chemical washing strips surface impurities, processing dust and metallic residues, so the crystal surfaces are clean and hold better in the bond.',
    bay: 'Hot acid baths under extraction, fume hood, acid-resistant wash station and acid store',
  },
  {
    id: 'coating',
    name: 'Nickel Coating',
    body: 'Grit is coated in-house with electroless nickel at the target weight percentage. The coating improves retention in metal and resin bonds and carries heat away from the cutting zone.',
    bay: 'Stirred, heated electroless nickel reactors, rinse filter, weighing bench, drying oven',
  },
  {
    id: 'mesh',
    name: 'Mesh Sorting & Tabling',
    body: 'Test sieves separate the grit into uniform mesh sizes. Shape-sorting tables then separate the crystal shapes, from sharp, fast-cutting grains to tough, blocky crystals.',
    bay: 'Sieve shakers, shape-sorting tables',
  },
  {
    id: 'micron',
    name: 'Micron & Sub-Micron Grading',
    body: 'Sedimentation and centrifugation separate the powder into micron and sub-micron grades for lapping, honing and polishing.',
    bay: 'Settling columns, centrifuges and clean bench',
  },
  {
    id: 'qc-mesh',
    name: 'QC Mesh',
    body: 'Mesh grades are thoroughly checked before release, using sieves, microscope and Image-Pro analysis (& T.i, TTi on demand).',
    bay: 'Test sieves, microscope and image analysis',
  },
  {
    id: 'qc-micron',
    name: 'QC Micron',
    body: 'Micron grades are stringently tested by Malvern and Elzone particle size distribution (PSD) and SEM.',
    bay: 'Particle size analyser and scanning electron microscope',
  },
];

export const CONTACT_URL = 'https://designsystemuri.vercel.app/contact';
