import {
  BasketIcon, BookOpenIcon, BowlFoodIcon, BowlSteamIcon, CakeIcon, CalculatorIcon, CalendarBlankIcon, ChartBarIcon, ChartLineUpIcon, ChartPieIcon, ChefHatIcon, ClockCounterClockwiseIcon, ClockIcon,
  CoffeeIcon, CoinsIcon, CookieIcon, CookingPotIcon, CrownIcon, CurrencyInrIcon, FlowerLotusIcon, ForkKnifeIcon, GearSixIcon, HamburgerIcon, HandCoinsIcon, HeartIcon, HouseIcon, IceCreamIcon, LeafIcon,
  ListIcon, MoneyIcon, NotebookIcon, PizzaIcon, ReceiptIcon, ShoppingBagIcon, ShoppingCartIcon, SlidersHorizontalIcon, SquaresFourIcon, StarIcon, StorefrontIcon, TrendUpIcon, WalletIcon, WrenchIcon, type Icon,
} from "@phosphor-icons/react";

/** Icons a shop can pick for its logo and menu. The name is what is saved. */
export const ICONS: Record<string, Icon> = {
  Receipt: ReceiptIcon, Calculator: CalculatorIcon, Shop: StorefrontIcon, Cart: ShoppingCartIcon, Bag: ShoppingBagIcon, Basket: BasketIcon, Rupee: CurrencyInrIcon,
  Wallet: WalletIcon, Money: MoneyIcon, Coins: CoinsIcon, Pay: HandCoinsIcon, History: ClockCounterClockwiseIcon, Clock: ClockIcon, Calendar: CalendarBlankIcon,
  Notebook: NotebookIcon, Bars: ChartBarIcon, Line: ChartLineUpIcon, Pie: ChartPieIcon, Rising: TrendUpIcon, Fork: ForkKnifeIcon, Book: BookOpenIcon,
  List: ListIcon, Squares: SquaresFourIcon, Chef: ChefHatIcon, Pot: CookingPotIcon, Bowl: BowlFoodIcon, Steam: BowlSteamIcon, Cookie: CookieIcon,
  Cake: CakeIcon, Coffee: CoffeeIcon, Burger: HamburgerIcon, Pizza: PizzaIcon, "Ice cream": IceCreamIcon, Lotus: FlowerLotusIcon, Leaf: LeafIcon,
  Star: StarIcon, Heart: HeartIcon, Crown: CrownIcon, House: HouseIcon, Gear: GearSixIcon, Sliders: SlidersHorizontalIcon, Wrench: WrenchIcon,
};
