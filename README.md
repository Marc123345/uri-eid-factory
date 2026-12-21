# E.I.D Process Floor (concept)

Interactive 3D concept of the E.I.D Ltd process floor: one batch followed through the seven departments
(Crushing & Tumbling, Chemical Cleaning, Nickel Coating, Mesh Sorting & Tabling, Micron Grading,
Sub-Micron Grading, QC Mesh / QC Micron). Next.js 16 + React Three Fiber; the hall is modelled by script in Blender.

    npm run dev        # http://localhost:5310
    npm run blender    # rebuild scripts/blender/out/plant.glb (Blender 4.2 in ~/Applications)
    npm run models     # compress to public/models/plant.glb(.gz) and refresh lib/model-versions.json

- Copy lives in `lib/content.ts` and only restates what the E.I.D website says about each process.
- Moving parts are named objects in the model (see the docstring in `scripts/blender/generate_plant.py`) and are animated in `components/Scene.tsx`.
- The equipment is illustrative, not a plan of the real factory. Not deployed.
