import { useState } from "react";
import dusk from "@/assets/app-dusk.webp";
import forest from "@/assets/app-forest.webp";
import glass from "@/assets/app-glass.webp";
import rose from "@/assets/app-rose.webp";
import sand from "@/assets/app-sand.webp";

const LOOKS = [
  { name: "Sable", image: sand, color: "#8a5015" },
  { name: "Rose", image: rose, color: "#a63a66" },
  { name: "Forêt", image: forest, color: "#7fce9f" },
  { name: "Crépuscule", image: dusk, color: "#b9a2f2" },
  { name: "Translucide", image: glass, color: "#7b61ff" },
];

export function Themes() {
  const [at, setAt] = useState(3);
  const look = LOOKS[at] ?? LOOKS[0];
  return (
    <>
      <div className="stage shot">
        {LOOKS.map((l, i) => (
          <img
            key={l.name}
            src={l.image}
            width={880}
            height={1040}
            loading="lazy"
            hidden={i !== at}
            alt={`Ghostnote avec l'apparence ${l.name}`}
          />
        ))}
      </div>
      <fieldset className="looks">
        <legend>Apparence : {look?.name}</legend>
        {LOOKS.map((l, i) => (
          <label key={l.name} style={{ background: l.color }}>
            <input
              type="radio"
              name="look"
              checked={i === at}
              onChange={() => setAt(i)}
            />
            <span>{l.name}</span>
          </label>
        ))}
      </fieldset>
    </>
  );
}
