// Built-in explanations for the most common beginner Python errors.
// They work with no internet and no API key, and they cover both the editor's messages (Pylance)
// and the messages Python prints when a program crashes.
// Every hint points the student toward the fix without writing it for them.

import { ErrorInfo, Explanation } from './types';

interface Text {
  title: string;
  summary: string;
  more: string;
  where: string;
  hint: string;
}

interface Rule {
  id: string;
  patterns: RegExp[];
  highlights: (m: RegExpMatchArray, e: ErrorInfo) => string[];
  en: (m: RegExpMatchArray, e: ErrorInfo) => Text;
  es: (m: RegExpMatchArray, e: ErrorInfo) => Text;
}

const c = (s: string | undefined) => '`' + (s ?? '').trim() + '`';
const typeName: Record<string, { en: string; es: string }> = {
  str: { en: 'text (str)', es: 'texto (str)' },
  int: { en: 'a whole number (int)', es: 'un número entero (int)' },
  float: { en: 'a decimal number (float)', es: 'un número decimal (float)' },
  list: { en: 'a list', es: 'una lista' },
  dict: { en: 'a dictionary (dict)', es: 'un diccionario (dict)' },
  NoneType: { en: 'None (nothing)', es: 'None (nada)' },
  None: { en: 'None (nothing)', es: 'None (nada)' },
  tuple: { en: 'a tuple', es: 'una tupla' },
  bool: { en: 'True/False (bool)', es: 'True/False (bool)' },
};
const tn = (t: string | undefined, lang: 'en' | 'es') => {
  const clean = (t ?? '')
    .replace(/^Literal\[.*\]$/, m => (m.includes("'") || m.includes('"') ? 'str' : 'int'))
    .replace(/^(\w+)\[.*\]$/, '$1')
    .trim();
  return typeName[clean]?.[lang] ?? c(clean);
};

/** A tiny example of each mistake and what Python says about it. Shown in Detailed mode. Never the fix. */
const EXAMPLES: Record<string, string> = {
  'undefined-name': 'color = "blue"\nprint(colour)\n# NameError: name \'colour\' is not defined',
  'unbound-local': 'if temp > 30:\n    message = "Hot"\nprint(message)   # fails when temp is 30 or less',
  'str-concat': 'age = 15\nprint("Age: " + age)\n# TypeError: can only concatenate str (not "int") to str',
  'unsupported-operand': 'pets = input("How many pets? ")   # input() gives text\nprint(pets + 1)\n# TypeError: can only concatenate str (not "int") to str',
  'index-range': 'colors = ["red", "green", "blue"]   # positions 0, 1, 2\nprint(colors[3])\n# IndexError: list index out of range',
  'key-error': 'ages = {"Sam": 14}\nprint(ages["sam"])\n# KeyError: \'sam\'',
  'zero-division': 'slices = 8\nfriends = 0\nprint(slices / friends)\n# ZeroDivisionError: division by zero',
  'bad-number': 'answer = "twelve"\nnumber = int(answer)\n# ValueError: invalid literal for int() with base 10: \'twelve\'',
  'none-attribute': 'names = ["Zoe", "Ali"].sort()   # sort() changes the list and returns None\nnames.append("Kim")\n# AttributeError: \'NoneType\' object has no attribute \'append\'',
  'attribute': 'word = "hello"\nword.append("!")\n# AttributeError: \'str\' object has no attribute \'append\'',
  'not-callable': 'sum = 10\nprint(sum([1, 2, 3]))\n# TypeError: \'int\' object is not callable',
  'not-subscriptable': 'score = 95\nprint(score[0])\n# TypeError: \'int\' object is not subscriptable',
  'missing-argument': 'def greet(name, age):\n    print(name, age)\ngreet("Ava")\n# TypeError: greet() missing 1 required positional argument: \'age\'',
  'too-many-arguments': 'def double(n):\n    return n * 2\ndouble(3, 4)\n# TypeError: double() takes 1 positional argument but 2 were given',
  'equals-in-condition': 'if score = 100:\n    print("Perfect!")\n# SyntaxError: invalid syntax. Maybe you meant \'==\'',
  'missing-colon': 'while lives > 0\n    play()\n# SyntaxError: expected \':\'',
  'unclosed-bracket': 'print(max(4, 9)\n# SyntaxError: \'(\' was never closed',
  'unterminated-string': 'print("Game over)\n# SyntaxError: unterminated string literal',
  'expected-indent': 'for i in range(3):\nprint(i)\n# IndentationError: expected an indented block',
  'bad-indent': 'x = 5\n  y = 6\n# IndentationError: unexpected indent',
  'module-not-found': 'import mathh\n# ModuleNotFoundError: No module named \'mathh\'',
  'file-not-found': 'open("notes.txt")   # but the file is called Notes.txt\n# FileNotFoundError: No such file or directory: \'notes.txt\'',
  'recursion': 'def count(n):\n    return count(n + 1)   # never stops\ncount(1)\n# RecursionError: maximum recursion depth exceeded',
  'generic-syntax': 'total = 5 +\n# SyntaxError: invalid syntax',
};

export const RULES: Rule[] = [
  {
    id: 'undefined-name',
    patterns: [/name '(.+?)' is not defined/, /^"(.+?)" is not defined/],
    highlights: m => [m[1], 'not defined'],
    en: (m, e) => ({
      title: `Python doesn't know ${c(m[1])}`,
      summary: `You used ${c(m[1])}, but Python never saw it being created. This is usually a typo, missing quotes around text, or a variable used before it's made.`,
      more: `Think of variables as labeled boxes. Python only knows the boxes you've already labeled. If you use a label it has never seen, even one letter off or with different capitals, it has no idea what you mean.`,
      where: `Line ${e.line}, where ${c(m[1])} appears.`,
      hint: `Is ${c(m[1])} spelled exactly the same, capitals included, where you created it? If it's meant to be text, does it need quotes?`,
    }),
    es: (m, e) => ({
      title: `Python no conoce ${c(m[1])}`,
      summary: `Usaste ${c(m[1])}, pero Python nunca vio que se creara. Casi siempre es un error de escritura, faltan comillas alrededor de un texto, o la variable se usa antes de crearla.`,
      more: `Piensa en las variables como cajas con etiqueta. Python solo conoce las cajas que ya etiquetaste. Si usas una etiqueta que nunca vio, aunque sea por una letra o una mayúscula, no sabe a qué te refieres.`,
      where: `Línea ${e.line}, donde aparece ${c(m[1])}.`,
      hint: `¿${c(m[1])} está escrito exactamente igual, con las mismas mayúsculas, que donde lo creaste? Si es un texto, ¿necesita comillas?`,
    }),
  },
  {
    id: 'unbound-local',
    patterns: [/(?:local variable|cannot access local variable) '(.+?)'/, /^"(.+?)" is possibly unbound/],
    highlights: m => [m[1]],
    en: (m, e) => ({
      title: `${c(m[1])} might not exist yet`,
      summary: `${c(m[1])} is used before it's guaranteed to have a value. Maybe it only gets created inside an if-statement or loop that doesn't always run.`,
      more: `It's like reading a note you only write on sunny days. On a rainy day, the note doesn't exist, so there's nothing to read.`,
      where: `Line ${e.line}. Then look above it for where ${c(m[1])} gets its first value.`,
      hint: `Is there a path through your code where ${c(m[1])} never gets set? Could you give it a starting value earlier?`,
    }),
    es: (m, e) => ({
      title: `${c(m[1])} quizás aún no existe`,
      summary: `${c(m[1])} se usa antes de que sea seguro que tiene un valor. Tal vez solo se crea dentro de un if o un bucle que no siempre se ejecuta.`,
      more: `Es como leer una nota que solo escribes los días soleados. Un día lluvioso la nota no existe, así que no hay nada que leer.`,
      where: `Línea ${e.line}. Luego busca más arriba dónde ${c(m[1])} recibe su primer valor.`,
      hint: `¿Hay algún camino en tu código donde ${c(m[1])} nunca recibe un valor? ¿Podrías darle un valor inicial antes?`,
    }),
  },
  {
    id: 'str-concat',
    patterns: [/can only concatenate str \(not "(\w+)"\) to str/],
    highlights: m => ['concatenate str', `"${m[1]}"`],
    en: (m, e) => ({
      title: `Mixing text and ${tn(m[1], 'en')}`,
      summary: `You're using ${c('+')} to join text with ${tn(m[1], 'en')}. Python only joins text to other text with ${c('+')}.`,
      more: `${c('"Age: " + 15')} is like gluing a word to a number. Python won't guess what you want, so you have to turn the number into text first.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `Which part of this line isn't text? Is there a way to turn it into text, or to print things without ${c('+')}?`,
    }),
    es: (m, e) => ({
      title: `Mezclando texto con ${tn(m[1], 'es')}`,
      summary: `Estás usando ${c('+')} para unir texto con ${tn(m[1], 'es')}. Python solo une texto con otro texto usando ${c('+')}.`,
      more: `${c('"Edad: " + 15')} es como pegar una palabra a un número. Python no adivina lo que quieres, así que primero debes convertir el número en texto.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `¿Qué parte de esta línea no es texto? ¿Hay alguna forma de convertirla en texto, o de imprimir sin usar ${c('+')}?`,
    }),
  },
  {
    id: 'unsupported-operand',
    patterns: [
      /unsupported operand type\(s\) for (.+?): '(\w+)' and '(\w+)'/,
      /^Operator "(.+?)" not supported for types "(.+?)" and "(.+?)"/,
    ],
    highlights: m => [m[1], m[2], m[3]],
    en: (m, e) => ({
      title: `Can't use ${c(m[1])} on these two types`,
      summary: `You're using ${c(m[1])} with ${tn(m[2], 'en')} and ${tn(m[3], 'en')}. Python doesn't know how to combine those two kinds of values.`,
      more: `Math works on numbers, and joining works on text. Mixing them is like adding 3 apples to the word "banana". Often one of the values is text because it came from ${c('input()')}.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `What type is each side of ${c(m[1])}? If one came from ${c('input()')}, what type does ${c('input()')} give you?`,
    }),
    es: (m, e) => ({
      title: `No se puede usar ${c(m[1])} con estos tipos`,
      summary: `Estás usando ${c(m[1])} con ${tn(m[2], 'es')} y ${tn(m[3], 'es')}. Python no sabe cómo combinar esos dos tipos de valores.`,
      more: `Las operaciones matemáticas funcionan con números, y unir funciona con texto. Mezclarlos es como sumar 3 manzanas a la palabra "banana". A menudo uno de los valores es texto porque vino de ${c('input()')}.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `¿Qué tipo tiene cada lado de ${c(m[1])}? Si uno vino de ${c('input()')}, ¿qué tipo devuelve ${c('input()')}?`,
    }),
  },
  {
    id: 'index-range',
    patterns: [/index out of range/],
    highlights: () => ['index out of range'],
    en: (_m, e) => ({
      title: 'Asking for a spot that doesn\'t exist',
      summary: `You asked for a position in a list (or string) that's past the end. In Python, positions start at 0, so a list of 3 items has positions 0, 1 and 2.`,
      more: `It's like a 3-seat row where the seats are numbered 0, 1 and 2. Asking for seat 3 means asking for a seat that isn't there.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `How long is the list at this moment, and what number are you using inside the ${c('[ ]')}? If this is in a loop, what's the last number the loop reaches?`,
    }),
    es: (_m, e) => ({
      title: 'Pidiendo una posición que no existe',
      summary: `Pediste una posición de una lista (o texto) que está después del final. En Python las posiciones empiezan en 0, así que una lista de 3 elementos tiene las posiciones 0, 1 y 2.`,
      more: `Es como una fila de 3 asientos numerados 0, 1 y 2. Pedir el asiento 3 es pedir un asiento que no está.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `¿Qué tan larga es la lista en ese momento, y qué número usas dentro de ${c('[ ]')}? Si está en un bucle, ¿cuál es el último número al que llega?`,
    }),
  },
  {
    id: 'key-error',
    patterns: [/^KeyError: (.+)$/],
    highlights: m => [m[1]],
    en: (m, e) => ({
      title: `The key ${c(m[1])} isn't in the dictionary`,
      summary: `You looked up ${c(m[1])} in a dictionary, but that key isn't there. Keys have to match exactly, including capitals and spaces.`,
      more: `A dictionary is like a phone's contact list. Searching for "mom" won't find a contact saved as "Mom".`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `Print the dictionary's keys right before this line. Is ${c(m[1])} spelled the same way as one of them?`,
    }),
    es: (m, e) => ({
      title: `La clave ${c(m[1])} no está en el diccionario`,
      summary: `Buscaste ${c(m[1])} en un diccionario, pero esa clave no está. Las claves deben coincidir exactamente, incluidas mayúsculas y espacios.`,
      more: `Un diccionario es como los contactos de un teléfono. Buscar "mamá" no encuentra un contacto guardado como "Mamá".`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `Imprime las claves del diccionario justo antes de esta línea. ¿${c(m[1])} está escrito igual que alguna de ellas?`,
    }),
  },
  {
    id: 'zero-division',
    patterns: [/ZeroDivisionError/, /division by zero/],
    highlights: () => ['division by zero', 'zero'],
    en: (_m, e) => ({
      title: 'Dividing by zero',
      summary: `Something on this line was divided by 0, and that has no answer in math, so Python stops.`,
      more: `Splitting 10 cookies among 0 friends doesn't make sense, and Python agrees.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `What number is after the ${c('/')} or ${c('%')} at this moment? When could it become 0, and what should your program do then?`,
    }),
    es: (_m, e) => ({
      title: 'División entre cero',
      summary: `Algo en esta línea se dividió entre 0, y eso no tiene respuesta en matemáticas, así que Python se detiene.`,
      more: `Repartir 10 galletas entre 0 amigos no tiene sentido, y Python está de acuerdo.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `¿Qué número hay después de ${c('/')} o ${c('%')} en ese momento? ¿Cuándo podría ser 0, y qué debería hacer tu programa entonces?`,
    }),
  },
  {
    id: 'bad-number',
    patterns: [/invalid literal for int\(\) with base 10: (.+)$/, /could not convert string to float: (.+)$/],
    highlights: m => [m[1]],
    en: (m, e) => ({
      title: `${c(m[1])} isn't a number`,
      summary: `You tried to turn ${c(m[1])} into a number, but it contains something that isn't a number, like letters, spaces, a decimal point for ${c('int()')}, or nothing at all.`,
      more: `${c('int("42")')} works because "42" looks like a number. ${c('int("forty-two")')} can't work because Python doesn't read words as numbers.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `Where did ${c(m[1])} come from? If someone typed it, what happens if they type something unexpected?`,
    }),
    es: (m, e) => ({
      title: `${c(m[1])} no es un número`,
      summary: `Intentaste convertir ${c(m[1])} en un número, pero contiene algo que no es un número: letras, espacios, un punto decimal en ${c('int()')}, o está vacío.`,
      more: `${c('int("42")')} funciona porque "42" parece un número. ${c('int("cuarenta")')} no puede funcionar porque Python no lee palabras como números.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `¿De dónde salió ${c(m[1])}? Si alguien lo escribió, ¿qué pasa si escribe algo inesperado?`,
    }),
  },
  {
    id: 'none-attribute',
    patterns: [/'NoneType' object has no attribute '(\w+)'/, /^Cannot access attribute "(\w+)" for class "None"/],
    highlights: m => ['NoneType', m[1]],
    en: (m, e) => ({
      title: `Using ${c('.' + m[1])} on nothing (None)`,
      summary: `The value before ${c('.' + m[1])} is ${c('None')}, which means "nothing". This often happens when a function doesn't ${c('return')} anything, or when you save the result of something like ${c('list.sort()')}.`,
      more: `It's like asking an empty box for its color. There's nothing in it to ask.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `Where did the value before ${c('.' + m[1])} come from? Does that function actually ${c('return')} something?`,
    }),
    es: (m, e) => ({
      title: `Usando ${c('.' + m[1])} sobre nada (None)`,
      summary: `El valor antes de ${c('.' + m[1])} es ${c('None')}, que significa "nada". Suele pasar cuando una función no hace ${c('return')}, o cuando guardas el resultado de algo como ${c('list.sort()')}.`,
      more: `Es como preguntarle su color a una caja vacía. No hay nada dentro a quien preguntar.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `¿De dónde vino el valor antes de ${c('.' + m[1])}? ¿Esa función realmente devuelve algo con ${c('return')}?`,
    }),
  },
  {
    id: 'attribute',
    patterns: [/'(\w+)' object has no attribute '(\w+)'/, /^Cannot access attribute "(\w+)" for class "(.+?)"/],
    highlights: m => [m[1], m[2]],
    en: (m, e) => {
      // The two message formats put the type and the attribute in opposite orders.
      const runtime = /object has no attribute/.test(m[0]);
      const type = runtime ? m[1] : m[2];
      const attr = runtime ? m[2] : m[1];
      return {
        title: `${tn(type, 'en')} has no ${c(attr)}`,
        summary: `You used ${c('.' + attr)} on ${tn(type, 'en')}, but that kind of value doesn't have anything called ${c(attr)}. It could be a typo, or the value might not be the type you expected.`,
        more: `Each type comes with its own tools. Text has ${c('.upper()')}, lists have ${c('.append()')}. Asking text to ${c('.append()')} is like asking a pencil to play music.`,
        where: `Line ${e.line}: ${c(e.codeLine)}`,
        hint: `Is ${c(attr)} spelled right? Try ${c('print(type(...))')} on the value just before this line. Is it the type you thought?`,
      };
    },
    es: (m, e) => {
      const runtime = /object has no attribute/.test(m[0]);
      const type = runtime ? m[1] : m[2];
      const attr = runtime ? m[2] : m[1];
      return {
        title: `${tn(type, 'es')} no tiene ${c(attr)}`,
        summary: `Usaste ${c('.' + attr)} sobre ${tn(type, 'es')}, pero ese tipo de valor no tiene nada llamado ${c(attr)}. Puede ser un error de escritura, o el valor no es del tipo que esperabas.`,
        more: `Cada tipo trae sus propias herramientas. El texto tiene ${c('.upper()')}, las listas tienen ${c('.append()')}. Pedirle a un texto ${c('.append()')} es como pedirle a un lápiz que toque música.`,
        where: `Línea ${e.line}: ${c(e.codeLine)}`,
        hint: `¿${c(attr)} está bien escrito? Prueba ${c('print(type(...))')} con el valor justo antes de esta línea. ¿Es del tipo que pensabas?`,
      };
    },
  },
  {
    id: 'not-callable',
    patterns: [/'(\w+)' object is not callable/],
    highlights: m => [m[1], 'not callable'],
    en: (m, e) => ({
      title: `Treating ${tn(m[1], 'en')} like a function`,
      summary: `You put ${c('( )')} after something that is ${tn(m[1], 'en')}, not a function. Often a variable has the same name as a function (like naming a variable ${c('input')} or ${c('sum')}).`,
      more: `${c('( )')} means "run this". You can run a function, but you can't run a number or a piece of text.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `What's right before the ${c('( )')}? Did you reuse that name for a variable somewhere above?`,
    }),
    es: (m, e) => ({
      title: `Usando ${tn(m[1], 'es')} como si fuera una función`,
      summary: `Pusiste ${c('( )')} después de algo que es ${tn(m[1], 'es')}, no una función. Muchas veces una variable tiene el mismo nombre que una función (como llamar a una variable ${c('input')} o ${c('sum')}).`,
      more: `${c('( )')} significa "ejecuta esto". Puedes ejecutar una función, pero no un número o un texto.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `¿Qué hay justo antes de ${c('( )')}? ¿Usaste ese nombre para una variable más arriba?`,
    }),
  },
  {
    id: 'not-subscriptable',
    patterns: [/'(\w+)' object is not subscriptable/, /^Object of type "(.+?)" is not subscriptable/],
    highlights: m => [m[1], 'not subscriptable'],
    en: (m, e) => ({
      title: `Using ${c('[ ]')} on ${tn(m[1], 'en')}`,
      summary: `${c('[ ]')} picks an item out of a list, string or dictionary, but here it's used on ${tn(m[1], 'en')}, which doesn't hold items.`,
      more: `You can ask a bookshelf for "the 2nd book", but you can't ask a single number for its 2nd item.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `What is the value right before the ${c('[ ]')}? Did you mean to use ${c('( )')} to call a function instead?`,
    }),
    es: (m, e) => ({
      title: `Usando ${c('[ ]')} sobre ${tn(m[1], 'es')}`,
      summary: `${c('[ ]')} saca un elemento de una lista, texto o diccionario, pero aquí se usa sobre ${tn(m[1], 'es')}, que no guarda elementos.`,
      more: `Puedes pedirle a un librero "el 2º libro", pero no puedes pedirle a un número su 2º elemento.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `¿Qué valor hay justo antes de ${c('[ ]')}? ¿Querías usar ${c('( )')} para llamar a una función?`,
    }),
  },
  {
    id: 'missing-argument',
    patterns: [/(\w+)\(\) missing (\d+) required positional arguments?: (.+)$/, /^Argument missing for parameter "(.+?)"/, /^Arguments missing for parameters (.+)$/],
    highlights: m => [m[0].includes('missing for') ? m[1] : m[3] ?? m[1]],
    en: (m, e) => {
      const what = m[0].includes('missing for') ? m[1].replace(/"/g, '') : (m[3] ?? '').replace(/'/g, '');
      return {
        title: 'A function needs more information',
        summary: `This function expects to receive ${c(what)}, but the call doesn't give it. Every parameter in a function's ${c('def')} line needs a value when you call it.`,
        more: `It's like a vending machine that needs both money and a button press. Do only one, and nothing comes out.`,
        where: `Line ${e.line}: ${c(e.codeLine)}`,
        hint: `Look at the function's ${c('def')} line. How many values does it ask for, and how many are inside the ${c('( )')} on this line?`,
      };
    },
    es: (m, e) => {
      const what = m[0].includes('missing for') ? m[1].replace(/"/g, '') : (m[3] ?? '').replace(/'/g, '');
      return {
        title: 'A la función le falta información',
        summary: `Esta función espera recibir ${c(what)}, pero la llamada no se lo da. Cada parámetro en la línea ${c('def')} necesita un valor cuando llamas a la función.`,
        more: `Es como una máquina expendedora que necesita dinero y que presiones un botón. Si solo haces una cosa, no sale nada.`,
        where: `Línea ${e.line}: ${c(e.codeLine)}`,
        hint: `Mira la línea ${c('def')} de la función. ¿Cuántos valores pide, y cuántos hay dentro de ${c('( )')} en esta línea?`,
      };
    },
  },
  {
    id: 'too-many-arguments',
    patterns: [/(\w+)\(\) takes (\d+) positional arguments? but (\d+) (?:were|was) given/, /^Expected (\d+) positional arguments?/],
    highlights: m => m.slice(1).filter(Boolean),
    en: (_m, e) => ({
      title: 'Too many values given to a function',
      summary: `This call passes more values than the function accepts. If it's a method inside a class, a missing ${c('self')} in the ${c('def')} line is a common cause.`,
      more: `It's like handing a cashier three items when the bag only fits two.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `Count the values inside the ${c('( )')} here, then count the parameters in the function's ${c('def')} line. Do they match?`,
    }),
    es: (_m, e) => ({
      title: 'Demasiados valores para la función',
      summary: `Esta llamada pasa más valores de los que la función acepta. Si es un método dentro de una clase, olvidar ${c('self')} en la línea ${c('def')} es una causa común.`,
      more: `Es como darle tres cosas al cajero cuando en la bolsa solo caben dos.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `Cuenta los valores dentro de ${c('( )')} aquí y luego los parámetros de la línea ${c('def')}. ¿Coinciden?`,
    }),
  },
  {
    id: 'equals-in-condition',
    patterns: [/Maybe you meant '==' /, /invalid syntax\. Maybe you meant '=='/],
    highlights: () => ["'=='"],
    en: (_m, e) => ({
      title: '`=` where Python expected `==`',
      summary: `A single ${c('=')} means "store this value". To ask "are these equal?" (like in an ${c('if')}), Python uses ${c('==')}.`,
      more: `${c('x = 5')} puts 5 in the box. ${c('x == 5')} asks whether the box holds 5. They look alike but do completely different jobs.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `On this line, are you trying to store a value or compare two values?`,
    }),
    es: (_m, e) => ({
      title: '`=` donde Python esperaba `==`',
      summary: `Un solo ${c('=')} significa "guarda este valor". Para preguntar "¿son iguales?" (como en un ${c('if')}), Python usa ${c('==')}.`,
      more: `${c('x = 5')} pone 5 en la caja. ${c('x == 5')} pregunta si la caja tiene 5. Se parecen pero hacen trabajos totalmente distintos.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `En esta línea, ¿quieres guardar un valor o comparar dos valores?`,
    }),
  },
  {
    id: 'missing-colon',
    patterns: [/expected ':'/, /^Expected ":"/],
    highlights: () => ["':'", '":"'],
    en: (_m, e) => ({
      title: 'Missing a colon',
      summary: `Lines that start a block, like ${c('if')}, ${c('for')}, ${c('while')}, ${c('def')}, ${c('else')} and ${c('class')}, must end with ${c(':')}.`,
      more: `The colon is Python's way of saying "here comes the indented part". Without it, Python doesn't know a block is starting.`,
      where: `The end of line ${e.line}: ${c(e.codeLine)}`,
      hint: `Look at the very end of this line. What's the last character there?`,
    }),
    es: (_m, e) => ({
      title: 'Faltan los dos puntos',
      summary: `Las líneas que empiezan un bloque, como ${c('if')}, ${c('for')}, ${c('while')}, ${c('def')}, ${c('else')} y ${c('class')}, deben terminar en ${c(':')}.`,
      more: `Los dos puntos son la forma de Python de decir "aquí viene la parte con sangría". Sin ellos, Python no sabe que empieza un bloque.`,
      where: `Al final de la línea ${e.line}: ${c(e.codeLine)}`,
      hint: `Mira el final de esta línea. ¿Cuál es el último carácter?`,
    }),
  },
  {
    id: 'unclosed-bracket',
    patterns: [/'(.)' was never closed/, /^"(.)" was not closed/, /does not match opening parenthesis '(.)'/],
    highlights: m => [m[1], 'never closed', 'not closed'],
    en: (m, e) => ({
      title: `An open ${c(m[1])} never gets closed`,
      summary: `There's a ${c(m[1])} that opens but never closes. Every ${c('(')}, ${c('[')} and ${c('{')} needs a partner.`,
      more: `Brackets work like parentheses in math. If you open one and never close it, Python keeps reading the next lines as part of it, so the error can show up a line or two later.`,
      where: `Start at line ${e.line} and count the brackets.`,
      hint: `Count the ${c(m[1])} on this line, then count the closing ones. Are the numbers the same?`,
    }),
    es: (m, e) => ({
      title: `Un ${c(m[1])} abierto nunca se cierra`,
      summary: `Hay un ${c(m[1])} que se abre pero nunca se cierra. Cada ${c('(')}, ${c('[')} y ${c('{')} necesita su pareja.`,
      more: `Los paréntesis funcionan como en matemáticas. Si abres uno y no lo cierras, Python sigue leyendo las líneas siguientes como parte de él, así que el error puede aparecer una o dos líneas después.`,
      where: `Empieza en la línea ${e.line} y cuenta los paréntesis.`,
      hint: `Cuenta los ${c(m[1])} en esta línea y luego los que cierran. ¿Son la misma cantidad?`,
    }),
  },
  {
    id: 'unterminated-string',
    patterns: [/unterminated (?:triple-quoted )?string literal/, /^String literal is unterminated/, /EOL while scanning string literal/],
    highlights: () => ['unterminated', 'string literal'],
    en: (_m, e) => ({
      title: 'Text that never ends',
      summary: `A piece of text starts with a quote but doesn't end with a matching one, so Python thinks the rest of the line is still text.`,
      more: `Quotes come in pairs, like bookends. ${c('"hello')} has a left bookend but no right one.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `Find each quote on this line. Does every opening quote have a matching closing quote of the same kind?`,
    }),
    es: (_m, e) => ({
      title: 'Un texto que nunca termina',
      summary: `Un texto empieza con comillas pero no termina con otras iguales, así que Python cree que el resto de la línea sigue siendo texto.`,
      more: `Las comillas van en pares, como sujetalibros. ${c('"hola')} tiene el de la izquierda pero no el de la derecha.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `Busca cada comilla en esta línea. ¿Cada comilla que abre tiene otra igual que cierra?`,
    }),
  },
  {
    id: 'expected-indent',
    patterns: [/expected an indented block/, /^Expected indented block/],
    highlights: () => ['indented block'],
    en: (_m, e) => ({
      title: 'This block needs to be indented',
      summary: `After a line ending in ${c(':')}, the next line has to be indented (pushed right with spaces or Tab). Python uses indentation to know what's inside the block.`,
      more: `Indentation is how Python groups lines, the way bullet points group ideas under a heading.`,
      where: `The line right after line ${Math.max(1, e.line - 1)}'s ${c(':')}, near line ${e.line}.`,
      hint: `Which lines should run as part of the ${c('if')}/${c('for')}/${c('def')} above? Are they pushed in further than it?`,
    }),
    es: (_m, e) => ({
      title: 'Este bloque necesita sangría',
      summary: `Después de una línea que termina en ${c(':')}, la siguiente debe tener sangría (empujada a la derecha con espacios o Tab). Python usa la sangría para saber qué hay dentro del bloque.`,
      more: `La sangría es la forma en que Python agrupa líneas, como las viñetas agrupan ideas bajo un título.`,
      where: `La línea justo después de los ${c(':')}, cerca de la línea ${e.line}.`,
      hint: `¿Qué líneas deberían ejecutarse como parte del ${c('if')}/${c('for')}/${c('def')} de arriba? ¿Están más a la derecha que él?`,
    }),
  },
  {
    id: 'bad-indent',
    patterns: [/unexpected indent/, /unindent does not match/, /^Unexpected indentation/, /^Unindent not expected/, /^Unindent amount does not match/, /inconsistent use of tabs and spaces/],
    highlights: () => ['indent', 'Unindent', 'indentation', 'tabs and spaces'],
    en: (_m, e) => ({
      title: 'The spacing at the start of a line is off',
      summary: `This line is indented more or less than Python expects. Lines in the same block need to start at exactly the same spot.`,
      more: `Python reads spacing like an outline. If one line is shifted by a single space, Python can't tell which group it belongs to. Mixing Tab and spaces can cause this too, even when it looks fine.`,
      where: `The start of line ${e.line}: ${c(e.codeLine)}`,
      hint: `Compare where this line starts with the lines above it. Which line should it line up with?`,
    }),
    es: (_m, e) => ({
      title: 'El espacio al inicio de la línea no cuadra',
      summary: `Esta línea tiene más o menos sangría de la que Python espera. Las líneas del mismo bloque deben empezar exactamente en el mismo lugar.`,
      more: `Python lee los espacios como un esquema. Si una línea se mueve un solo espacio, Python no sabe a qué grupo pertenece. Mezclar Tab y espacios también lo causa, aunque se vea bien.`,
      where: `El inicio de la línea ${e.line}: ${c(e.codeLine)}`,
      hint: `Compara dónde empieza esta línea con las de arriba. ¿Con cuál debería alinearse?`,
    }),
  },
  {
    id: 'module-not-found',
    patterns: [/No module named '(.+?)'/, /^Import "(.+?)" could not be resolved/],
    highlights: m => [m[1]],
    en: (m, e) => ({
      title: `Python can't find ${c(m[1])}`,
      summary: `You're importing ${c(m[1])}, but Python can't find it. Either the name is misspelled, or it's an extra package that isn't installed for the Python you're using.`,
      more: `Some modules come with Python (like ${c('random')} and ${c('math')}). Others are add-ons you install first with ${c('pip')}, like apps on a phone.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `Is ${c(m[1])} spelled the way its documentation spells it? Is it built into Python, or does it need to be installed?`,
    }),
    es: (m, e) => ({
      title: `Python no encuentra ${c(m[1])}`,
      summary: `Estás importando ${c(m[1])}, pero Python no lo encuentra. O el nombre está mal escrito, o es un paquete extra que no está instalado para el Python que usas.`,
      more: `Algunos módulos vienen con Python (como ${c('random')} y ${c('math')}). Otros son extras que primero instalas con ${c('pip')}, como apps en un teléfono.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `¿${c(m[1])} está escrito como en su documentación? ¿Viene con Python o hay que instalarlo?`,
    }),
  },
  {
    id: 'file-not-found',
    patterns: [/No such file or directory: '(.+?)'/],
    highlights: m => [m[1]],
    en: (m, e) => ({
      title: `Can't find the file ${c(m[1])}`,
      summary: `Your program tried to open ${c(m[1])}, but there's no file with that name where Python is looking.`,
      more: `Python looks in the folder your program is running from. If the file is somewhere else, or the name is slightly different (like .txt vs .TXT), Python can't find it.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `Is the file in the same folder as your .py file? Is the name, including the extension, exactly right?`,
    }),
    es: (m, e) => ({
      title: `No se encuentra el archivo ${c(m[1])}`,
      summary: `Tu programa intentó abrir ${c(m[1])}, pero no hay un archivo con ese nombre donde Python está buscando.`,
      more: `Python busca en la carpeta desde donde se ejecuta tu programa. Si el archivo está en otro lugar, o el nombre es un poco distinto (como .txt y .TXT), Python no lo encuentra.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `¿El archivo está en la misma carpeta que tu archivo .py? ¿El nombre, con la extensión, es exactamente igual?`,
    }),
  },
  {
    id: 'recursion',
    patterns: [/maximum recursion depth exceeded/],
    highlights: () => ['maximum recursion depth'],
    en: (_m, e) => ({
      title: 'A function keeps calling itself forever',
      summary: `A function calls itself over and over without ever stopping, until Python gives up.`,
      more: `It's like two mirrors facing each other. Without a point where it stops, it goes on forever.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `When should this function stop calling itself? Is there an ${c('if')} that returns without calling itself again, and does your input ever reach it?`,
    }),
    es: (_m, e) => ({
      title: 'Una función se llama a sí misma sin parar',
      summary: `Una función se llama a sí misma una y otra vez sin detenerse nunca, hasta que Python se rinde.`,
      more: `Es como dos espejos frente a frente. Sin un punto donde parar, sigue para siempre.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `¿Cuándo debería dejar de llamarse esta función? ¿Hay un ${c('if')} que devuelva un valor sin volver a llamarse, y tu entrada llega a él?`,
    }),
  },
  {
    id: 'eof-input',
    patterns: [/^EOFError/],
    highlights: () => ['EOF'],
    en: (_m, e) => ({
      title: 'Your program asked for typed input',
      summary: `This program uses ${c('input()')}, and Run with Explain can't type answers for you yet, so Python stopped there. This isn't a bug in your code.`,
      more: `Run with Explain runs your program in the background to catch errors. Programs that wait for typing need a real terminal.`,
      where: `Line ${e.line}: ${c(e.codeLine)}`,
      hint: `Use VS Code's normal Run button to type your answers. If it crashes there, the error will be explained in the editor.`,
    }),
    es: (_m, e) => ({
      title: 'Tu programa pidió que escribas algo',
      summary: `Este programa usa ${c('input()')} y Run with Explain todavía no puede escribir respuestas por ti, así que Python se detuvo ahí. No es un error de tu código.`,
      more: `Run with Explain ejecuta tu programa en segundo plano para atrapar errores. Los programas que esperan que escribas necesitan una terminal real.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}`,
      hint: `Usa el botón normal de Run de VS Code para escribir tus respuestas.`,
    }),
  },
  {
    id: 'generic-syntax',
    patterns: [/^SyntaxError: invalid syntax/, /^Expected expression/, /^Statements must be separated by newlines or semicolons/, /^SyntaxError/],
    highlights: () => ['invalid syntax', 'Expected expression', 'SyntaxError'],
    en: (_m, e) => ({
      title: 'Python can\'t read this line',
      summary: `Something on this line doesn't follow Python's grammar rules. Common causes are a missing comma, quote, bracket or ${c(':')}, or an extra symbol.`,
      more: `Python reads code the way a spell-checker reads a sentence. One missing piece of punctuation can make the whole line unreadable. The real mistake is sometimes on the line just above.`,
      where: `Line ${e.line}: ${c(e.codeLine)}, and the line above it.`,
      hint: `Read the line slowly, symbol by symbol. Is anything missing between two words or values, or left over at the end?`,
    }),
    es: (_m, e) => ({
      title: 'Python no puede leer esta línea',
      summary: `Algo en esta línea no sigue las reglas de gramática de Python. Causas comunes: falta una coma, comilla, paréntesis o ${c(':')}, o sobra un símbolo.`,
      more: `Python lee el código como un corrector lee una oración. Un signo que falta puede hacer ilegible toda la línea. A veces el error real está en la línea de arriba.`,
      where: `Línea ${e.line}: ${c(e.codeLine)}, y la línea de arriba.`,
      hint: `Lee la línea despacio, símbolo por símbolo. ¿Falta algo entre dos palabras o valores, o sobra algo al final?`,
    }),
  },
];

export function offlineLang(language: string): 'en' | 'es' | null {
  if (language === 'English') return 'en';
  if (language === 'Spanish') return 'es';
  return null;
}

/** Returns an offline explanation, or null if no rule matches. */
export function explainOffline(e: ErrorInfo, language: string): Explanation | null {
  const full = e.errorType ? `${e.errorType}: ${e.message}` : e.message;
  const lang = offlineLang(language);
  for (const rule of RULES) {
    for (const p of rule.patterns) {
      const m = full.match(p) ?? e.message.match(p);
      if (!m) continue;
      const t = (lang === 'es' ? rule.es : rule.en)(m, e);
      const highlights = rule.highlights(m, e).filter(h => h && e.original.includes(h));
      return {
        ...t,
        example: EXAMPLES[rule.id],
        highlights,
        source: 'offline',
        note: lang === null ? `Shown in English: offline explanations are available in English and Spanish. Add a Groq API key for ${language}.` : undefined,
      };
    }
  }
  return null;
}

/** Last resort when nothing matches and AI isn't available. */
export function explainGeneric(e: ErrorInfo, language: string): Explanation {
  const es = offlineLang(language) === 'es';
  const type = e.errorType || (es ? 'un problema' : 'a problem');
  return {
    title: es ? `Python encontró ${e.errorType ? c(type) : type}` : `Python found ${e.errorType ? c(type) : type}`,
    summary: es
      ? `Decode todavía no tiene una explicación sin conexión para este error. La parte más útil del mensaje original suele ser la última línea.`
      : `Decode doesn't have an offline explanation for this one yet. The most useful part of the original message is usually its last line.`,
    where: es ? `Línea ${e.line}: ${c(e.codeLine)}` : `Line ${e.line}: ${c(e.codeLine)}`,
    hint: es
      ? `¿Qué esperabas que pasara en esta línea, y qué valores tienen las variables justo antes? Prueba con print() para verlos.`
      : `What did you expect this line to do, and what values do the variables have right before it? Try print() to see them.`,
    highlights: e.errorType ? [e.errorType] : [],
    source: 'generic',
  };
}
