// Same ids, names and order as the table "vehicle_types" in the database.
export const vehicles = [
  { id: 'hatchback', name: 'Hatchback' },
  { id: 'sedan', name: 'Sedan' },
  { id: 'ertiga', name: 'Ertiga' },
  { id: 'suv', name: 'SUV' },
  { id: 'innova', name: 'INNOVA' },
  { id: 'innova_crysta', name: 'INNOVA CRYSTA' },
  { id: 'force_traveller', name: 'FORCE Traveller' },
  { id: 'bus', name: 'Bus' },
];

export const vehicleName = (id: string) => vehicles.find((vehicle) => vehicle.id === id)?.name ?? id;
