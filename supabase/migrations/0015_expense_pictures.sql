-- Photos for expense items (public/expense/<name>.webp), and the raw materials the shop buys that were not on the list yet.
update expense_items set icon = 'pic:vim' where id = 6;
update expense_items set icon = 'pic:chivda' where id = 30;
update expense_items set icon = 'pic:sweetbox' where id = 35;
update expense_items set icon = 'pic:gas' where id = 12;
update expense_items set icon = 'pic:bread' where id = 1;
update expense_items set icon = 'pic:silver' where id = 27;
update expense_items set icon = 'pic:chilli' where id = 14;
update expense_items set icon = 'pic:onion' where id = 25;
update expense_items set icon = 'pic:waterjar' where id = 17;
update expense_items set icon = 'pic:coconut' where id = 22;
update expense_items set icon = 'pic:cauliflower' where id = 29;
update expense_items set icon = 'pic:lemon' where id = 26;
update expense_items set icon = 'pic:potato' where id = 24;
insert into expense_items (icon, name_en, name_mr, unit, ask, sort) values
('pic:menustand', 'Menu stand', 'मेनू स्टँड', 'pc', true, 600),
('pic:garbage', 'Garbage bags', 'कचरा पिशवी', 'pkt', true, 610),
('pic:scrubber', 'Scrubber, sponge', 'घासणी', 'pc', true, 620),
('pic:napkin', 'Tissue napkins', 'टिश्यू पेपर', 'pkt', true, 630),
('pic:spoon', 'Wooden spoons', 'लाकडी चमचे', 'pkt', true, 640),
('pic:bowl', 'Leaf bowls', 'द्रोण', 'pkt', true, 650),
('pic:samosa', 'Samosa', 'समोसा', 'pc', true, 660),
('pic:tape', 'Tape', 'टेप', 'pc', true, 670),
('pic:container', 'Containers', 'कंटेनर डबे', 'pkt', true, 680),
('pic:butterpaper', 'Butter paper', 'बटर पेपर', 'pc', true, 690),
('pic:biscuit', 'Biscuits', 'बिस्किट', 'pkt', true, 700),
('pic:tissueroll', 'Tissue roll', 'टिश्यू रोल', 'pc', true, 710),
('pic:dates', 'Dates', 'खजूर', 'kg', true, 720),
('pic:tamarind', 'Tamarind', 'चिंच', 'kg', true, 730),
('pic:rosewater', 'Rose water', 'गुलाब पाणी', 'pc', true, 740),
('pic:coins', 'Coins (change)', 'सुटे पैसे', null, true, 750),
('pic:kewra', 'Kewra water', 'केवडा पाणी', 'pc', true, 760),
('pic:saffron', 'Saffron', 'केशर', 'g', true, 770),
('pic:pista', 'Pistachio', 'पिस्ता', 'kg', true, 780),
('pic:glucose', 'Liquid glucose', 'लिक्विड ग्लुकोज', 'kg', true, 790),
('pic:handwash', 'Hand wash', 'हँडवॉश', 'pc', true, 800),
('pic:oil', 'Oil tin', 'तेल डबा', 'pc', true, 810),
('pic:ice', 'Ice', 'बर्फ', 'kg', true, 820),
('pic:matki', 'Matki', 'मटकी', 'kg', true, 830),
('pic:apron', 'Apron', 'ॲप्रन', 'pc', true, 840),
('pic:coriander', 'Coriander', 'कोथिंबीर', 'pc', true, 850),
('pic:peas', 'Green peas', 'मटार', 'kg', true, 860),
('pic:mint', 'Mint', 'पुदिना', 'pc', true, 870),
('pic:ginger', 'Ginger', 'आले', 'kg', true, 880),
('pic:tomato', 'Tomato', 'टोमॅटो', 'kg', true, 890),
('pic:haircap', 'Hair caps', 'हेअर कॅप', 'pkt', true, 900),
('pic:curry', 'Curry leaves', 'कढीपत्ता', 'pc', true, 910),
('pic:garlic', 'Garlic', 'लसूण', 'kg', true, 920),
('pic:capsicum', 'Capsicum', 'ढोबळी मिरची', 'kg', true, 930),
('pic:jaggery', 'Jaggery', 'गूळ', 'kg', true, 940),
('pic:gloves', 'Gloves', 'हातमोजे', 'pkt', true, 950),
('pic:cloth', 'Cleaning cloth', 'फडके', 'pc', true, 960),
('pic:scale', 'Weighing scale', 'वजन काटा', 'pc', true, 970);
