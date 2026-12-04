INSERT INTO "prompt_definitions" ("key", "prompt_text", "prompt_rw", "tier", "intent") VALUES
('green_flag', 'A green flag I look for...', 'Ikimenyetso cyiza nshaka ku muntu ni...', 1, 'serious'),
('weekend_joy', 'My ideal weekend looks like...', 'Icyumweru cyanjye cyiza giteye gite...', 1, 'all'),
('family_value', 'One value I want in my future family...', 'Indangagaciro nshaka mu muryango wanjye...', 1, 'marriage'),
('conversation', 'We will get along if we can talk about...', 'Tuzumvikana niba dushobora kuganira kuri...', 1, 'all'),
('small_joy', 'A small thing that makes me happy...', 'Ikintu gito kintera ibyishimo...', 1, 'all'),
('growth', 'Something I am working to become better at...', 'Ikintu ndimo kwitoza kugira ngo ndusheho kuba mwiza...', 1, 'all'),
('relationship', 'The relationship I am building towards...', 'Umubano nifuza kubaka ugana...', 1, 'serious'),
('tradition', 'A tradition I hope to keep alive...', 'Umuco nifuza gukomeza...', 1, 'marriage'),
('first_date', 'A first date I would genuinely enjoy...', 'Itariki ya mbere nakwishimira...', 1, 'all'),
('community', 'A cause or community I care about...', 'Ikintu cyangwa umuryango nitaho...', 1, 'all')
ON CONFLICT ("key") DO NOTHING;
