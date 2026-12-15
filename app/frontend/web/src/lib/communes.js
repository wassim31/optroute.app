export const COMMUNES = [
  ["Es Sénia", 35.645, -0.632], ["Hassi Ameur", 35.655, -0.530], ["Hassi Bounif", 35.612, -0.553],
  ["Belgaid", 35.705, -0.564], ["Aïn El Turck", 35.745, -0.766], ["Bir El Djir", 35.722, -0.550],
  ["Sidi Chami", 35.615, -0.680], ["El Kerma", 35.625, -0.600], ["Gdyel", 35.780, -0.430],
  ["Arzew", 35.850, -0.312], ["Mers El Kébir", 35.728, -0.700], ["Misserghin", 35.610, -0.780],
  ["Oued Tlelat", 35.550, -0.450],
];

export const norm = (s) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
export const COUNTRY = "Oran, Algeria";
