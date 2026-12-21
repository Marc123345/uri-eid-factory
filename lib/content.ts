// Copy restates what E.I.D's own website says about each process; "In this bay" names the equipment modelled.
export const BAY_X = [-21, -14, -7, 0, 7, 14, 21];
export const AISLE_Z = 3.2;

export interface Department { id: string; name: string; body: string; bay: string }

export const DEPARTMENTS: Department[] = [
  {
    id: 'crushing',
    name: 'Crushing & Tumbling',
    body: 'Raw diamond is crushed in E.I.D’s own mills, then tumbled to shape the crystals: sharp, free-cutting grains for some grades, blocky, strong crystals for others.',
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
    name: 'Micron Grading',
    body: 'Below mesh sizes, sedimentation and centrifugation classify the powder into micron grades for lapping, honing and polishing.',
    bay: 'Sedimentation columns, settling tanks, centrifuge',
  },
  {
    id: 'submicron',
    name: 'Sub-Micron Grading',
    body: 'The finest fractions are classified below one micron, for the final polishing of silicon, sapphire, SiC and GaN wafers.',
    bay: 'High-speed centrifuges, column rack, clean bench',
  },
  {
    id: 'qc',
    name: 'QC Mesh, QC Micron',
    body: 'Every batch is checked before release. Mesh grades by sieve, microscope and Image-Pro analysis; micron grades by Malvern particle size distribution and SEM.',
    bay: 'Microscope and image analysis, particle size analyser, SEM, retained samples',
  },
];

export const CONTACT_URL = 'https://designsystemuri.vercel.app/contact';
