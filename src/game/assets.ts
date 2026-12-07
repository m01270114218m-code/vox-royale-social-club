import avatar from "@/assets/game/avatar.webp";
import bird from "@/assets/game/bird.webp";
import btnClose from "@/assets/game/btn-close.webp";
import btnHelp from "@/assets/game/btn-help.webp";
import btnMusic from "@/assets/game/btn-music.webp";
import btnPlus from "@/assets/game/btn-plus.webp";
import cabin from "@/assets/game/cabin.webp";
import chicken from "@/assets/game/chicken.webp";
import chip from "@/assets/game/chip.webp";
import coin from "@/assets/game/coin.webp";
import corn from "@/assets/game/corn.webp";
import crown from "@/assets/game/crown.webp";
import fish from "@/assets/game/fish.webp";
import grapes from "@/assets/game/grapes.webp";
import lettuce from "@/assets/game/lettuce.webp";
import lion from "@/assets/game/lion.webp";
import meat from "@/assets/game/meat.webp";
import medal1 from "@/assets/game/medal1.webp";
import medal2 from "@/assets/game/medal2.webp";
import medal3 from "@/assets/game/medal3.webp";
import notebook from "@/assets/game/notebook.webp";
import octopus from "@/assets/game/octopus.webp";
import pizza from "@/assets/game/pizza.webp";
import salad from "@/assets/game/salad.webp";
import sky from "@/assets/game/sky.webp";
import strawberry from "@/assets/game/strawberry.webp";
import trophy from "@/assets/game/trophy.webp";
import winburst from "@/assets/game/winburst.webp";
import type { BetTarget } from "./rules";

export const ART = {
  avatar: avatar,
  bird: bird,
  btnClose: btnClose,
  btnHelp: btnHelp,
  btnMusic: btnMusic,
  btnPlus: btnPlus,
  cabin: cabin,
  chip: chip,
  coin: coin,
  crown: crown,
  lion: lion,
  notebook: notebook,
  sky: sky,
  trophy: trophy,
  winburst: winburst,
} as const;

/** Medals for first, second and third place. */
export const MEDAL_ART = [medal1, medal2, medal3] as const;

export const FOOD_ART: Record<BetTarget, string> = {
  chicken: chicken,
  octopus: octopus,
  fish: fish,
  meat: meat,
  grapes: grapes,
  lettuce: lettuce,
  corn: corn,
  strawberry: strawberry,
  salad: salad,
  pizza: pizza,
};

export const FOOD_NAME: Record<BetTarget, string> = {
  chicken: "دجاج",
  octopus: "أخطبوط",
  fish: "سمك",
  meat: "لحم",
  grapes: "عنب",
  lettuce: "خس",
  corn: "ذرة",
  strawberry: "فراولة",
  salad: "سلطة",
  pizza: "بيتزا",
};
