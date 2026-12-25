-- Ortografía de la carta: tildes, palabras mal escritas, marcas y mayúscula al
-- comienzo en productos, opciones, menú del día, bebidas y textos de la carta.
-- Solo cambia cómo se leen: precios, fotos y pedidos quedan igual.

-- Cambia la palabra respetando si venía en minúscula, Mayúscula o TODO MAYÚSCULA.
CREATE FUNCTION pg_temp.palabra(t TEXT, mala TEXT, buena TEXT) RETURNS TEXT LANGUAGE sql AS $f$
  SELECT CASE WHEN t !~* ('\m(' || mala || ')\M') THEN t ELSE
    regexp_replace(regexp_replace(regexp_replace(t,
      '\m(' || mala || ')\M', buena, 'g'),
      '\m(' || upper(left(mala, 1)) || substr(mala, 2) || ')\M', upper(left(buena, 1)) || substr(buena, 2), 'g'),
      '\m(' || upper(mala) || ')\M', upper(buena), 'g') END
$f$;

CREATE FUNCTION pg_temp.orto(t TEXT) RETURNS TEXT LANGUAGE plpgsql AS $f$
DECLARE p TEXT[]; r TEXT := t;
BEGIN
  IF t IS NULL OR btrim(t) = '' THEN RETURN t; END IF;
  -- "Ajiaco + Pechuga" (menú completo): cada parte por su lado.
  IF r LIKE '% + %' THEN RETURN (SELECT string_agg(pg_temp.orto(x), ' + ' ORDER BY n) FROM regexp_split_to_table(r, ' \+ ') WITH ORDINALITY y(x, n)); END IF;
  r := regexp_replace(btrim(r), '[ \t]+', ' ', 'g');
  r := regexp_replace(r, ' +([,;])', '\1', 'g');
  r := regexp_replace(r, ',([[:alpha:]])', ', \1', 'g');
  FOREACH p SLICE 1 IN ARRAY ARRAY[
    ['limon','limón'],['maracuya','maracuyá'],['guanabana','guanábana'],['platano','plátano'],['platanos','plátanos'],['patacon','patacón'],['patacónes','patacones'],
    ['chicharron','chicharrón'],['chicharrónes','chicharrones'],['chicarron','chicharrón'],['chicharon','chicharrón'],['jamon','jamón'],['champiñon','champiñón'],['champinon','champiñón'],['champinones','champiñones'],
    ['salmon','salmón'],['atun','atún'],['cafe','café'],['aji','ají'],['azucar','azúcar'],['maiz','maíz'],['chocolo','chócolo'],['pina','piña'],['almibar','almíbar'],['aromatica','aromática'],['aromaticas','aromáticas'],
    ['pure','puré'],['alinos','aliños'],['alino','aliño'],['nino','niño'],['ninos','niños'],['menu','menú'],['menus','menús'],['dia','día'],['dias','días'],['porcion','porción'],['adicion','adición'],['racion','ración'],
    ['albondiga','albóndiga'],['albondigas','albóndigas'],['almojabana','almojábana'],['almojabanas','almojábanas'],['bunuelo','buñuelo'],['bunuelos','buñuelos'],['brocoli','brócoli'],['oregano','orégano'],['pimenton','pimentón'],
    ['sandia','sandía'],['melon','melón'],['higado','hígado'],['rinon','riñón'],['espaguetti','espagueti'],['espaguettis','espaguetis'],['esparragos','espárragos'],['lasana','lasaña'],
    ['amburguesa','hamburguesa'],['anburguesa','hamburguesa'],['hamburgesa','hamburguesa'],['quecito','quesito'],['ensalda','ensalada'],['aguacte','aguacate'],['ahuacate','aguacate'],['mostasa','mostaza'],['cerbeza','cerveza'],['cervesa','cerveza'],['cervesas','cervezas'],
    ['mantequiya','mantequilla'],['choriso','chorizo'],['chorisos','chorizos'],['arros','arroz'],['guevo','huevo'],['guevos','huevos'],['huebo','huevo'],['huebos','huevos'],['garbansos','garbanzos'],['lentegas','lentejas'],['pezcado','pescado'],['pescao','pescado'],
    ['sudao','sudado'],['calentao','calentado'],['calentaos','calentados'],['rebuelto','revuelto'],['rebueltos','revueltos'],['cazerola','cacerola'],['caserola','cacerola'],['trosos','trozos'],['salchica','salchicha'],['salchichon','salchichón'],['nuguets','nuggets'],['nugets','nuggets'],
    ['aguila','águila'],['medellin','Medellín'],['antioqueno','antioqueño'],['bretana','Bretaña'],['costenita','costeñita'],['costeno','costeño'],['santafereno','santafereño'],['jose cuervo','José Cuervo'],['pinguino','pingüino'],
    ['musculo','músculo'],['sobrebarria','sobrebarriga'],['mojara','mojarra'],['tonica','tónica'],['michelda','michelada'],['clasico','clásico'],['clasica','clásica'],['jalapeno','jalapeño'],
    ['liquido','líquido'],['frio','frío'],['fria','fría'],['frias','frías'],['frios','fríos'],['ultimo','último'],['unico','único'],['tipica','típica'],['tipico','típico'],['tipicos','típicos'],['tipicas','típicas'],
    ['concepcion','Concepción'],['direccion','dirección'],['telefono','teléfono'],['miercoles','miércoles'],['sabado','sábado'],['sabados','sábados'],['atencion','atención'],['aqui','aquí'],['tambien','también'],['musica','música'],['informacion','información']
  ] LOOP
    r := pg_temp.palabra(r, p[1], p[2]);
  END LOOP;
  -- Marcas y medidas, siempre de una sola forma.
  FOREACH p SLICE 1 IN ARRAY ARRAY[
    ['\mali[sc]?tas b\.?b\.?q\M','alitas BBQ'],['\mbbq\M','BBQ'],['\mcoca ?-?cola\M','Coca-Cola'],['\mhats[uú]\M','Hatsu'],['\mtea hatsu\M','té Hatsu'],['\mte hatsu\M','té Hatsu'],['\mte (verde|helado|negro)\M','té \1'],
    ['\mtut+i ?frut+i\M','tutti frutti'],['\mvive ?100\M','Vive 100'],['\mred ?bull\M','Red Bull'],['\mhein+ek+en\M','Heineken'],['\mheiniken\M','Heineken'],['\mmoster\M','Monster'],['\mpepsi\M','Pepsi'],['\mbretaña\M','Bretaña'],
    ['\mclub colombia\M','Club Colombia'],['\mbuchanan''?s\M','Buchanan''s'],['\mold parr?\M','Old Parr'],['\m3 cordilleras\M','3 Cordilleras'],['\mlos cuates\M','Los Cuates'],
    ['(\d) ?ml\M','\1 ml'],['\m1[.,]5 ?(l|lt|lts|litros?)\M','1,5 L'],
    ['\mpapas francesas\M','papas a la francesa'],['\mporci[oó]n (frijol|frijoles)\M','porción de \1'],['\mlomo cerdo\M','lomo de cerdo'],['\mlomo res\M','lomo de res'],['\mcarne cerdo\M','carne de cerdo']
  ] LOOP
    r := regexp_replace(r, p[1], p[2], 'gi');
  END LOOP;
  RETURN upper(left(r, 1)) || substr(r, 2);
END $f$;

-- Lo que incluye un plato va después de dos puntos: no se le cambia la primera letra.
CREATE FUNCTION pg_temp.orto_incluye(t TEXT) RETURNS TEXT LANGUAGE sql AS $f$
  SELECT CASE WHEN btrim(t) ~ '^[[:lower:]]' THEN lower(left(pg_temp.orto(t), 1)) || substr(pg_temp.orto(t), 2) ELSE pg_temp.orto(t) END
$f$;

-- Lo guardado en JSON: solo los nombres y lo que incluye.
CREATE FUNCTION pg_temp.orto_json(j JSONB) RETURNS JSONB LANGUAGE sql AS $f$
  SELECT CASE jsonb_typeof(j)
    WHEN 'string' THEN to_jsonb(pg_temp.orto(j #>> '{}'))
    WHEN 'array' THEN COALESCE((SELECT jsonb_agg(pg_temp.orto_json(e) ORDER BY n) FROM jsonb_array_elements(j) WITH ORDINALITY x(e, n)), '[]')
    WHEN 'object' THEN COALESCE((SELECT jsonb_object_agg(k, CASE WHEN k = 'incluye' AND jsonb_typeof(v) = 'string' THEN to_jsonb(pg_temp.orto_incluye(v #>> '{}')) WHEN k IN ('nombre', 'sopa', 'seco', 'secos') THEN pg_temp.orto_json(v) ELSE v END) FROM jsonb_each(j) x(k, v)), '{}')
    ELSE j END
$f$;

UPDATE menu_categorias SET nombre = left(pg_temp.orto(nombre), 60) WHERE nombre IS DISTINCT FROM left(pg_temp.orto(nombre), 60);
UPDATE menu_items SET nombre = left(pg_temp.orto(nombre), 100), descripcion = pg_temp.orto(descripcion)
 WHERE (nombre, descripcion) IS DISTINCT FROM (left(pg_temp.orto(nombre), 100), pg_temp.orto(descripcion));
UPDATE menu_presentaciones SET nombre = left(pg_temp.orto(nombre), 60) WHERE nombre IS DISTINCT FROM left(pg_temp.orto(nombre), 60);
UPDATE menu_ingredientes SET nombre = left(pg_temp.orto(nombre), 60), grupo = left(pg_temp.orto(grupo), 40)
 WHERE (nombre, grupo) IS DISTINCT FROM (left(pg_temp.orto(nombre), 60), left(pg_temp.orto(grupo), 40));
UPDATE insumos SET nombre = pg_temp.orto(nombre) WHERE activo AND nombre IS DISTINCT FROM pg_temp.orto(nombre) AND length(pg_temp.orto(nombre)) <= 80;

-- Menú del día. Si al corregirlo quedara igual a otro plato activo, se deja como está.
DO $$
DECLARE x RECORD;
BEGIN
  FOR x IN SELECT id, nombre FROM menu_platos_dia LOOP
    BEGIN
      UPDATE menu_platos_dia SET nombre = pg_temp.orto(nombre) WHERE id = x.id AND nombre IS DISTINCT FROM pg_temp.orto(nombre);
    EXCEPTION WHEN unique_violation OR string_data_right_truncation THEN NULL;
    END;
  END LOOP;
END $$;
-- La sopa y el seco de un menú completo se corrigen igual que los sueltos.
UPDATE menu_platos_dia SET incluye = pg_temp.orto_incluye(incluye), sopa = pg_temp.orto(sopa), secos = pg_temp.orto_json(secos)
 WHERE (incluye, sopa, secos) IS DISTINCT FROM (pg_temp.orto_incluye(incluye), pg_temp.orto(sopa), pg_temp.orto_json(secos));
UPDATE menu_ciclo_dias SET platos = pg_temp.orto_json(platos) WHERE platos IS DISTINCT FROM pg_temp.orto_json(platos);
UPDATE menu_dia SET bebidas = pg_temp.orto_json(bebidas), texto = pg_temp.orto(texto)
 WHERE fecha >= (now() AT TIME ZONE 'America/Bogota' - interval '6 hours')::date
   AND (bebidas, texto) IS DISTINCT FROM (pg_temp.orto_json(bebidas), pg_temp.orto(texto));

UPDATE negocios SET bebidas_fijas = pg_temp.orto_json(bebidas_fijas) WHERE bebidas_fijas IS DISTINCT FROM pg_temp.orto_json(bebidas_fijas);

-- Textos de la carta (no toca teléfono ni redes).
UPDATE negocios SET carta = carta || (
  SELECT COALESCE(jsonb_object_agg(k, pg_temp.orto(v #>> '{}')), '{}') FROM jsonb_each(carta) x(k, v)
   WHERE k IN ('eslogan', 'horario', 'direccion', 'mensaje', 'domicilio_zona', 'domicilio_tiempo') AND jsonb_typeof(v) = 'string')
 WHERE jsonb_typeof(carta) = 'object';
