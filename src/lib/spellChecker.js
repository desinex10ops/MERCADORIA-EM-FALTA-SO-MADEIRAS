// Utility for converting all system text to UPPERCASE and applying Portuguese Building Materials & Hardware Spell-Checking

const dictionaryCorrections = {
  'CONEXOES': 'CONEXÕES',
  'CONEXAO': 'CONEXÃO',
  'DOBRADICA': 'DOBRADIÇA',
  'DOBRADISAS': 'DOBRADIÇAS',
  'DOBRADISA': 'DOBRADIÇA',
  'TABUA': 'TÁBUA',
  'TABUAS': 'TÁBUAS',
  'MADERA': 'MADEIRA',
  'MADERAIS': 'MADEIRAS',
  'HIDRAULICA': 'HIDRÁULICA',
  'HIDRAULICO': 'HIDRÁULICO',
  'ELETRICA': 'ELÉTRICA',
  'ELETRICO': 'ELÉTRICO',
  'LAMINA': 'LÂMINA',
  'LAMINAS': 'LÂMINAS'
};

export const correctSpellingAndUppercase = (inputStr) => {
  if (typeof inputStr !== 'string') return '';

  const upper = inputStr.toUpperCase().trim();
  if (!upper) return '';

  return upper.replace(/[A-ZÁÉÍÓÚÂÊÔÃÕÇ]+/g, (word) => dictionaryCorrections[word] || word);
};

export const spellCheckProps = {
  spellCheck: true,
  lang: 'pt-BR',
  autoCapitalize: 'characters'
};
