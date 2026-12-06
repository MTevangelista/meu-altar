-- Habilidades padrão de cada pastoral (docs/01-requisitos.md, 4.7).
-- "sort_order" é a ordem em que as funções aparecem na escala.
-- Os nomes são dados exibidos ao usuário, por isso ficam em português.

insert into public.skill (ministry, name, sort_order, master_of_ceremonies_only) values
  ('ALTAR_SERVERS', 'Cerimoniário Principal', 10, true),
  ('ALTAR_SERVERS', 'Aux. Ambão', 20, true),
  ('ALTAR_SERVERS', 'Aux. Credência', 30, true),
  ('ALTAR_SERVERS', 'Aux. Coroinhas', 40, true),
  ('ALTAR_SERVERS', 'Librífero', 50, false),
  ('ALTAR_SERVERS', 'Cruciferário', 60, false),
  ('ALTAR_SERVERS', 'Ceroferário', 70, false),
  ('ALTAR_SERVERS', 'Credência', 80, false),
  ('ALTAR_SERVERS', 'Sino', 90, false),
  ('ALTAR_SERVERS', 'Turiferário', 100, false),
  ('ALTAR_SERVERS', 'Naviculário', 110, false),
  ('LECTORS', 'Comentarista', 10, false),
  ('LECTORS', '1ª Leitura', 20, false),
  ('LECTORS', 'Salmista', 30, false),
  ('LECTORS', '2ª Leitura', 40, false),
  ('LECTORS', 'Preces', 50, false),
  ('MINISTERS', 'Distribuição da Comunhão', 10, false),
  ('MINISTERS', 'Exposição do Santíssimo', 20, false),
  ('MINISTERS', 'Comunhão aos Enfermos', 30, false),
  ('COMMUNICATIONS', 'Fotografia', 10, false),
  ('COMMUNICATIONS', 'Transmissão/Filmagem', 20, false),
  ('COMMUNICATIONS', 'Redes Sociais', 30, false),
  ('COMMUNICATIONS', 'Projeção/Som', 40, false);
