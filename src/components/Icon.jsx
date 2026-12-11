/* ══ ✒️ Icon — ไอคอนเส้น (lucide) แทน emoji ที่จุดวาดกลาง (2026-11-05 · คำสั่ง user "แท็บกับไอคอน" · UI-CONVENTIONS §6.36) ═══
   ทำไม: emoji วาดต่างกันทุกเครื่อง (Windows/Android/webOS TV) · มีสีของตัวเองชนพาเลต 5 สี · ดูไม่เป็นมืออาชีพ (comment 04/11)
   แนวทาง: **ไม่ไล่แก้ 277 ไฟล์** — ทะเบียน `icon: '🏭'` ใน NAV_ITEMS/PageHeader/เมนูยังเป็น emoji เหมือนเดิม
   แล้ว "แปลงที่จุดวาด" ด้วย `<Icon glyph="🏭" />` ⇒ ตัวที่มีใน `ICON_MAP` = ไอคอนเส้น · ไม่มี = วาด emoji เดิม (ไม่หาย ไม่พัง)
   · สี = `currentColor` เสมอ (ตามข้อความรอบตัว) · ขนาด = `size` px (default 16) · stroke 1.75
   · เพดาน Chromium 94: inline SVG ธรรมดา ผ่าน
   · เพิ่ม emoji ใหม่ในทะเบียนเมนู/หัวเพจ = เติม ICON_MAP ที่นี่ (มีด่าน `nav-icons-mapped` ใน regressionGuards)

   ใช้:  <Icon glyph={item.icon} size={17} />          // emoji → svg
         <Icon name="Search" size={14} />               // เรียกชื่อ lucide ตรง (ของใหม่ที่ไม่มี emoji)
         stripIcon('📋 รายการ MO') → 'รายการ MO'         // ตัด emoji นำหน้าป้าย (แท็บ) */
import {
  Recycle, Settings, Zap, CircleCheck, Plane, Plus, Sunrise, Kanban, Award, Landmark, House, Building2, Store,
  Factory, Tag, Users, HardHat, Lightbulb, Briefcase, FileText, Calendar, TrendingUp, TrendingDown, ChartColumn,
  ClipboardList, Ruler, BookOpen, Scroll, FilePenLine, Gauge, Megaphone, Package, Tv, Repeat, RefreshCw, Search,
  Lock, KeyRound, Bell, Link, Wrench, Bolt, Sparkles, Archive, Database, CalendarDays, Anvil, Map, Rocket, Truck,
  Siren, Hammer, UsersRound, Compass, Toolbox, Gamepad2, Camera, FolderOpen, Shield, ShieldCheck, PenLine, Globe,
  Drama, MessageSquare, BellOff, LogOut, Folder, Menu, QrCode, ClipboardCheck, Star, UserRound, Plug,
  Pin, PanelLeftClose, FlaskConical, UserRoundCheck, Target, ArrowUp, Undo2, Handshake, Upload, Flag, Receipt, Hand, Trash2, Download,
  BatteryCharging, BrickWall, ShoppingCart,
  TriangleAlert, RadioTower, Pencil, Save, LoaderCircle, Thermometer, CircleHelp, MapPin, Check, EyeOff,
  // 10/12 กวาด emoji ประดับทั้งระบบ (คำสั่ง user "ไล่แก้ให้หมด") — ไอคอนของตาราง EMOJI_LINE ข้างล่าง
  Accessibility, Activity, AlarmClock, Ambulance, Anchor, AppWindow, Armchair, ArrowDown, ArrowLeft, ArrowLeftRight, ArrowRight, Asterisk, Ban, Bandage, Banknote, Bike, Book, Bookmark, Bot, Box, Brain, Brush, Bug, Building, Bus, Calculator, Car, CaseSensitive, ChevronsDown, CircleDashed, CircleDot, CircleStop, Clapperboard, Clock, CloudSun, Coins, Construction, Container, CreditCard, Diamond, DoorOpen, Droplet, Droplets, Ear, Eye, FastForward, Files, Film, FireExtinguisher, Flame, Footprints, Frown, GraduationCap, HandHeart, Hash, Heart, Hospital, IdCard, Image, Inbox, Info, Keyboard, Layers, Library, Link2, ListOrdered, Loader, LockOpen, Luggage, Magnet, Mail, Mailbox, Medal, Meh, Mic, Microscope, Minus, Monitor, Moon, Mountain, Mouse, Network, OctagonX, Palette, Palmtree, Paperclip, PartyPopper, PenTool, Phone, Pointer, Printer, Projector, Puzzle, Redo2, Rewind, Scale, ScanBarcode, ScanFace, Scissors, Shirt, ShoppingBasket, Shuffle, Signal, SkipBack, SkipForward, SlidersHorizontal, SlidersVertical, Smartphone, Smile, Sprout, Square, SquareDashed, Stethoscope, StickyNote, Sun, SunMedium, Telescope, ThumbsUp, Ticket, TrafficCone, TreeDeciduous, TriangleRight, Turtle, Utensils, Volume2, VolumeX, Waves, Wind,
} from 'lucide-react';

export const ICON_MAP = {
  '♻️': Recycle, '⚙️': Settings, '⚡': Zap, '✅': CircleCheck, '✈️': Plane, '➕': Plus, '🌅': Sunrise, '🎴': Kanban,
  '🏅': Award, '🏛️': Landmark, '🏠': House, '🏢': Building2, '🏬': Store, '🏭': Factory, '🏷️': Tag, '👥': Users,
  '👷': HardHat, '💡': Lightbulb, '💼': Briefcase, '📄': FileText, '📅': Calendar, '📈': TrendingUp, '📉': TrendingDown,
  '📊': ChartColumn, '📋': ClipboardList, '📐': Ruler, '📖': BookOpen, '📜': Scroll, '📝': FilePenLine, '📟': Gauge,
  '📢': Megaphone, '📦': Package, '📺': Tv, '🔁': Repeat, '🔄': RefreshCw, '🔍': Search, '🔎': Search, '🔐': Lock,
  '🔑': KeyRound, '🔔': Bell, '🔌': Plug, '🔗': Link, '🔧': Wrench, '🔩': Bolt, '🔮': Sparkles, '🗃️': Archive, '🗄️': Database,
  '🗓': CalendarDays, '🗓️': CalendarDays, '🗜️': Anvil, '🗺️': Map, '🚀': Rocket, '🚚': Truck, '🚨': Siren, '🛠️': Hammer,
  '🔨': Hammer, '🧑‍🤝‍🧑': UsersRound, '🧭': Compass, '🧰': Toolbox, '🎮': Gamepad2, '📷': Camera, '📸': Camera,
  '🗂️': FolderOpen, '🛡️': Shield, '🦺': ShieldCheck, '✍️': PenLine, '🌐': Globe, '🎭': Drama, '💬': MessageSquare,
  '🔕': BellOff, '🚪': LogOut, '📁': Folder, '☰': Menu, '🔳': QrCode, '☑️': ClipboardCheck, '⭐': Star, '👤': UserRound,
  '🔋': BatteryCharging, '📘': BookOpen,   // 29/11 กิจกรรม Energy · กลยุทธ์ แผน-สโตร์
  '🎯': Target,   // 25/11 หมวดกิจกรรม (Target import อยู่แล้ว)
  '🗑️': Trash2,
  '🧱': BrickWall, '🛒': ShoppingCart, '🧪': FlaskConical,   // 09/12 เมนู Store Raw · Purchase · EDP
  '📤': Upload, '📥': Download,   // 27/11 Tool Bar มาตรฐาน (ของเดิม — หน้าอื่นยังใช้อยู่)
  /* 🔼 10/12 (คำสั่ง user) — Tool Bar ใช้ลูกศรมุม "คนใช้": อัพโหลด = ขึ้น · ดาวน์โหลด = ลง
     เดิม import ส่ง '📥' ซึ่งแมปเป็นไอคอน Download ⇒ หน้างานอ่านว่า "โหลดลงเครื่อง" แล้วหาปุ่มอัพไฟล์ไม่เจอ */
  '⬆️': Upload, '⬇️': Download,
};
const LUCIDE = {
  ArrowRight, ArrowDown, Recycle, Settings, Zap, CircleCheck, Plane, Plus, Sunrise, Kanban, Award, Landmark, House, Building2, Store, Factory,
  Tag, Users, HardHat, Lightbulb, Briefcase, FileText, Calendar, TrendingUp, TrendingDown, ChartColumn, ClipboardList,
  Ruler, BookOpen, Scroll, FilePenLine, Gauge, Megaphone, Package, Tv, Repeat, RefreshCw, Search, Lock, KeyRound, Bell,
  Link, Wrench, Bolt, Sparkles, Archive, Database, CalendarDays, Anvil, Map, Rocket, Truck, Siren, Hammer, UsersRound,
  Compass, Toolbox, Gamepad2, Camera, FolderOpen, Shield, ShieldCheck, PenLine, Globe, Drama, MessageSquare, BellOff,
  LogOut, Folder, Menu, QrCode, ClipboardCheck, Star, UserRound, Pin, PanelLeftClose,
  FlaskConical, UserRoundCheck, Target, ArrowUp, Undo2, Handshake, Upload, Flag, Receipt, Hand, Trash2, Download,
  // 10/12 หน้า topic ค่าไฟ (EnergyMqttTopics) — แทน emoji ในเนื้อหา (คำสั่ง user "icon standard ที่ดูทางการ")
  TriangleAlert, RadioTower, Pencil, Save, LoaderCircle, Thermometer, CircleHelp, MapPin, Check, EyeOff,
};

/* ✒️ 10/12 กวาด emoji ประดับทั้งระบบ (คำสั่ง user "เปลี่ยน…ไล่แก้ให้หมด · icon standard ที่ดูทางการ ไม่ใช้ emoji")
   ตาราง emoji (ตัด U+FE0F แล้ว) → ไอคอนเส้น · ใช้เมื่อ ICON_MAP ไม่มีคีย์นั้น · สัญลักษณ์สถานะ 🔴🟡🟢 ⚠ ✅ ✓ ✕ ⏳ ไม่อยู่ในนี้โดยตั้งใจ (user เลือกคงไว้) */
const EMOJI_LINE = {
  '🔧': Wrench, '🏭': Factory, '✏': Pencil, '⚙': Settings, '📦': Package, '📄': FileText, '✍': PenLine, '📋': ClipboardList,
  '🔍': Search, '➕': Plus, '📥': Download, '🔗': Link, '🔒': Lock, '📅': Calendar, '🌙': Moon, '📝': FilePenLine,
  '⚡': Zap, '🔩': Bolt, '☀': Sun, '🎯': Target, '📊': ChartColumn, '📷': Camera, '🏬': Store, '🚚': Truck,
  'ℹ': Info, '🧩': Puzzle, '💾': Save, '🔄': RefreshCw, '💰': Coins, '📈': TrendingUp, '📍': MapPin, '🔎': Search,
  '🗂': FolderOpen, '🧪': FlaskConical, '🏢': Building2, '👤': UserRound, '📜': Scroll, '🚨': Siren, '🔔': Bell, '⏰': AlarmClock,
  '🌐': Globe, '🔁': Repeat, '🗺': Map, '📐': Ruler, '📤': Upload, '🚫': Ban, '🛠': Hammer, '🔨': Hammer,
  '🗑': Trash2, '🎴': Kanban, '🧰': Toolbox, '🏷': Tag, '↩': Undo2, '🛡': Shield, '⭐': Star, '🧾': Receipt,
  '🗓': CalendarDays, '👥': Users, '🔐': Lock, '🔑': KeyRound, '💡': Lightbulb, '📌': Pin, '🆕': Sparkles, '🛒': ShoppingCart,
  '📺': Tv, '🖼': Image, '🔀': Shuffle, '🔭': Telescope, '🤝': Handshake, '⏭': SkipForward, '📉': TrendingDown, '📘': BookOpen,
  '💬': MessageSquare, '🧱': BrickWall, '📎': Paperclip, '👁': Eye, '📏': Ruler, '👷': HardHat, '🧭': Compass, '🪪': IdCard,
  '🏠': House, '🚀': Rocket, '🦺': ShieldCheck, '🌳': TreeDeciduous, '🖥': Monitor, '🧲': Magnet, '📱': Smartphone, '🕐': Clock,
  '🔓': LockOpen, '📞': Phone, '🧮': Calculator, '📚': Library, '💼': Briefcase, '📸': Camera, '🔢': Hash, '🔕': BellOff,
  '♻': Recycle, '🏛': Landmark, '🔌': Plug, '🗄': Database, '📲': Smartphone, '📁': Folder, '➖': Minus, '✂': Scissors,
  '🖨': Printer, '🗜': Anvil, '🧹': Brush, '👉': ArrowRight, '🛑': OctagonX, '🏁': Flag, '🧑‍🏭': HardHat, '🧑‍🤝‍🧑': UsersRound,
  '🔮': Sparkles, '🏃': Activity, '📡': RadioTower, '☰': Menu, '🙋': Hand, '🚦': TrafficCone, '🎭': Drama, '🌅': Sunrise,
  '🏅': Award, '🤖': Bot, '🔥': Flame, '👯': Users, '👍': ThumbsUp, '🧺': ShoppingBasket, '⏪': Rewind, '🫥': EyeOff,
  '⏮': SkipBack, '🌡': Thermometer, '📭': Inbox, '🎓': GraduationCap, '📣': Megaphone, '📖': BookOpen, '📬': Mailbox, '🐛': Bug,
  '☝': Pointer, '✋': Hand, '🎖': Medal, '🧊': Box, '💳': CreditCard, '👔': Shirt, '🎨': Palette, '⌨': Keyboard,
  '🩺': Stethoscope, '🚩': Flag, '🧠': Brain, '✒': PenTool, '📟': Gauge, '🗃': Archive, '↪': Redo2, '✊': Hand,
  '🕳': CircleDashed, '📑': Files, '🎉': PartyPopper, '☺': Smile, '😐': Meh, '☹': Frown, '🔲': SquareDashed, '📮': Mailbox,
  '🔘': CircleDot, '🚐': Bus, '🔚': CircleStop, '✨': Sparkles, '👆': Pointer, '✳': Asterisk, '📢': Megaphone, '🙈': EyeOff,
  '🔇': VolumeX, '🔊': Volume2, '🔬': Microscope, '📨': Mail, '👈': ArrowLeft, '⚖': Scale, '📂': FolderOpen, '🍱': Utensils,
  '💸': Banknote, '🐢': Turtle, '🖐': Hand, '⛑': HardHat, '🔶': Diamond, '⏩': FastForward, '🌱': Sprout, '🧳': Luggage,
  '🏪': Store, '🔫': ScanBarcode, '🌍': Globe, '✈': Plane, '📆': CalendarDays, '🚪': DoorOpen, '💧': Droplet, '🕒': Clock,
  '📽': Projector, '💵': Banknote, '🎛': SlidersHorizontal, '🪜': ListOrdered, '🚑': Ambulance, '🗒': StickyNote, '↔': ArrowLeftRight, '🕗': Clock,
  '📧': Mail, '🚛': Truck, '🎮': Gamepad2, '🎬': Clapperboard, '🏖': Palmtree, '🎫': Ticket, '🏗': Construction, '🪨': Mountain,
  '🔋': BatteryCharging, '🫧': Droplets, '🪛': Wrench, '💨': Wind, '🌀': Loader, '🦾': Bot, '⛓': Link2, '🪝': Anchor,
  '🧯': FireExtinguisher, '❤': Heart, '🔆': SunMedium, '😀': Smile, '🙏': HandHeart, '👇': ArrowDown, '🎞': Film, '🔻': TriangleRight,
  '🎤': Mic, '🪞': ScanFace, '♿': Accessibility, '📕': Book, '🕓': Clock, '👂': Ear, '🏳': Flag, '🌏': Globe,
  '🕵': Search, '🥾': Footprints, '🧤': Hand, '🃏': Layers, '🪟': AppWindow, '🏍': Bike, '🏙': Building, '🌊': Waves,
  '🆔': IdCard, '🌞': Sun, '✉': Mail, '🔖': Bookmark, '⏬': ChevronsDown, '🕘': Clock, '🌑': Moon, '🖱': Mouse,
  '🚗': Car, '🛂': ShieldCheck, '🕕': Clock, '🧑': UserRound, '🪑': Armchair, '🥇': Medal, '🥈': Medal, '🥉': Medal,
  '👨‍🔧': HardHat, '🔤': CaseSensitive, '🎚': SlidersVertical, '🧑‍🔧': HardHat, '📶': Signal, '🕸': Network, '🫙': Container, '🩹': Bandage,
  '🏥': Hospital, '🚶': Footprints, '🌤': CloudSun, '👀': Eye, '🈳': Square, '🎯 ': Target,
};
const lookup = (g) => { const k = String(g).trim(); return ICON_MAP[k] || EMOJI_LINE[k] || EMOJI_LINE[k.replace(/\uFE0F/g, '')] || null; };

// emoji นำหน้าป้าย (ชุดเดียวกับ LEAD_RE ใน utils/i18n.js — รวม variation selector / ZWJ / ช่องว่าง)
const LEAD_RE = /^(?:[\u{1F000}-\u{1FAFF}\u{2190}-\u{21FF}\u{2300}-\u{23FF}\u{2600}-\u{27BF}\u{25A0}-\u{25FF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}\u{1F1E6}-\u{1F1FF}]|\s)+/u;
export const stripIcon = (label) => (typeof label === 'string' ? label.replace(LEAD_RE, '') : label);
export const hasIcon = (glyph) => !!(glyph && lookup(glyph));

export default function Icon({ glyph, name, size = 16, strokeWidth = 1.75, style, className, title }) {
  // glyph ที่ไม่ใช่ข้อความ (element/ตัวเลข) = ส่งผ่านตามเดิม — ให้จุดวาดห่อ <Icon glyph={x.icon}> ได้ทุกกรณี (10/12)
  if (!name && glyph != null && typeof glyph !== 'string') return glyph;
  const C = name ? LUCIDE[name] : (glyph ? lookup(glyph) : null);
  if (C) {
    return <C size={size} strokeWidth={strokeWidth} aria-hidden="true" focusable="false" className={className}
      style={{ flexShrink: 0, verticalAlign: '-0.15em', ...style }} />;
  }
  if (glyph == null || glyph === '') return null;
  // ไม่มีใน map = emoji เดิม (เห็นได้ ไม่หาย) — เติม ICON_MAP เมื่อเจอ
  return <span aria-hidden="true" className={className} title={title}
    style={{ fontSize: size, lineHeight: 1, flexShrink: 0, display: 'inline-block', ...style }}>{glyph}</span>;
}
