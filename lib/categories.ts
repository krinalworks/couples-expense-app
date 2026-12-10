import {
  Baby, Bike, BookOpen, Car, Circle, Coffee, Dumbbell, Fuel, Gauge, Gift, HandHelping, Heart, House, Landmark,
  PawPrint, Pill, Plane, Repeat, Shield, Shirt, ShoppingBag, ShoppingBasket, Sparkles, SprayCan, Ticket, TrainFront,
  Utensils, Wifi, Wrench, Zap, type LucideIcon,
} from "lucide-react";

// Icon names stored in categories.icon (see schema.sql category_templates).
export const categoryIcons: Record<string, LucideIcon> = {
  basket: ShoppingBasket, home: House, bolt: Zap, wifi: Wifi, hand: HandHelping, spray: SprayCan, wrench: Wrench,
  utensils: Utensils, bike: Bike, coffee: Coffee, fuel: Fuel, car: Car, train: TrainFront, gauge: Gauge, pill: Pill,
  dumbbell: Dumbbell, sparkles: Sparkles, bag: ShoppingBag, shirt: Shirt, ticket: Ticket, repeat: Repeat,
  plane: Plane, gift: Gift, landmark: Landmark, shield: Shield, baby: Baby, paw: PawPrint, book: BookOpen,
  heart: Heart, circle: Circle,
};

export interface Category {
  id: string;
  name: string;
  icon: string;
  colour: string; // a category colour token name, e.g. "green"
}

// A few of the built-in categories, for the design page and tests.
export const sampleCategories: Category[] = [
  { id: "groceries", name: "Groceries", icon: "basket", colour: "green" },
  { id: "rent", name: "Rent", icon: "home", colour: "indigo" },
  { id: "eating_out", name: "Eating out", icon: "utensils", colour: "orange" },
  { id: "food_delivery", name: "Food delivery", icon: "bike", colour: "red" },
  { id: "cabs", name: "Cabs & autos", icon: "car", colour: "yellow" },
  { id: "utilities", name: "Electricity & water", icon: "bolt", colour: "amber" },
  { id: "shopping", name: "Shopping", icon: "bag", colour: "purple" },
  { id: "health", name: "Health & medicine", icon: "pill", colour: "rose" },
  { id: "travel", name: "Travel", icon: "plane", colour: "sky" },
  { id: "gifts", name: "Gifts", icon: "gift", colour: "pink" },
  { id: "other", name: "Other", icon: "circle", colour: "gray" },
];
