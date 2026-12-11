// Catalogo globale. L'ordine delle categorie è l'ordine fisso dei reparti
// (percorso tipico di un supermercato italiano).
// Si può modificare liberamente: ad ogni pubblicazione il database viene aggiornato
// (prodotti nuovi aggiunti, icone e reparti aggiornati; i prodotti tolti da qui restano nel database).

// Reparti rinominati: il vecchio nome viene convertito nel nuovo, mantenendo i prodotti.
export const renamedCategories = {
  'Carne e pesce': 'Carne',
  'Pasta, riso e dispensa': 'Pasta, riso e farine',
};

export const categories = [
  { name: 'Frutta e verdura', icon: '🥦', products: [
    // frutta
    ['Mele', '🍎'], ['Mele verdi', '🍏'], ['Pere', '🍐'], ['Banane', '🍌'], ['Arance', '🍊'], ['Arance da spremuta', '🍊'],
    ['Mandarini', '🍊'], ['Clementine', '🍊'], ['Limoni', '🍋'], ['Lime', '🍋'], ['Pompelmo', '🍊'], ['Uva', '🍇'],
    ['Fragole', '🍓'], ['Mirtilli', '🫐'], ['Lamponi', '🍓'], ['More', '🫐'], ['Ciliegie', '🍒'], ['Kiwi', '🥝'],
    ['Ananas', '🍍'], ['Mango', '🥭'], ['Melone', '🍈'], ['Anguria', '🍉'], ['Pesche', '🍑'], ['Albicocche', '🍑'],
    ['Prugne', '🍑'], ['Fichi', '🟣'], ['Cachi', '🟠'], ['Melograno', '🔴'], ['Cocco', '🥥'], ['Frutta secca', '🥜'],
    ['Noci', '🌰'], ['Mandorle', '🥜'], ['Nocciole', '🌰'], ['Datteri', '🟤'],
    // verdura
    ['Pomodori', '🍅'], ['Pomodorini', '🍅'], ['Insalata', '🥬'], ['Lattuga', '🥬'], ['Rucola', '🥬'],
    ['Valeriana', '🥬'], ['Insalata in busta', '🥗'], ['Spinaci', '🥬'], ['Bietole', '🥬'], ['Zucchine', '🥒'],
    ['Cetrioli', '🥒'], ['Carote', '🥕'], ['Patate', '🥔'], ['Patate dolci', '🍠'], ['Cipolle', '🧅'],
    ['Cipolle rosse', '🧅'], ['Cipollotti', '🧅'], ['Porri', '🧅'], ['Aglio', '🧄'], ['Peperoni', '🫑'],
    ['Peperoncino', '🌶️'], ['Melanzane', '🍆'], ['Funghi', '🍄'], ['Funghi champignon', '🍄'], ['Broccoli', '🥦'],
    ['Cavolfiore', '🥦'], ['Cavolo', '🥬'], ['Cavolo nero', '🥬'], ['Cavoletti di Bruxelles', '🥬'], ['Verza', '🥬'],
    ['Radicchio', '🥬'], ['Finocchi', '🌿'], ['Sedano', '🥬'], ['Carciofi', '🌿'], ['Asparagi', '🌿'],
    ['Fagiolini', '🫛'], ['Piselli freschi', '🫛'], ['Zucca', '🎃'], ['Mais', '🌽'], ['Barbabietole', '🟣'],
    ['Ravanelli', '🔴'], ['Zenzero', '🫚'], ['Avocado', '🥑'],
    // erbe
    ['Basilico', '🌿'], ['Prezzemolo', '🌿'], ['Rosmarino', '🌿'], ['Salvia', '🌿'], ['Menta', '🌿'], ['Erba cipollina', '🌿'] ] },

  { name: 'Pane e forno', icon: '🥖', products: [
    ['Pane', '🍞'], ['Pane integrale', '🍞'], ['Pane in cassetta', '🍞'], ['Pancarré', '🍞'], ['Panini', '🥯'],
    ['Panini per hamburger', '🍔'], ['Baguette', '🥖'], ['Rosette', '🥖'], ['Focaccia', '🫓'], ['Pizza bianca', '🫓'],
    ['Piadine', '🫓'], ['Tortillas', '🫓'], ['Pane arabo', '🫓'], ['Cornetti', '🥐'], ['Brioche', '🥐'],
    ['Crackers', '🍪'], ['Grissini', '🥖'], ['Taralli', '🥨'], ['Friselle', '🍞'], ['Gallette di riso', '🍘'],
    ['Pangrattato', '🍞'], ['Pane senza glutine', '🍞'] ] },

  { name: 'Salumi e formaggi', icon: '🧀', products: [
    // salumi
    ['Prosciutto crudo', '🥓'], ['Prosciutto cotto', '🍖'], ['Speck', '🥓'], ['Bresaola', '🥩'], ['Salame', '🍖'],
    ['Mortadella', '🍖'], ['Coppa', '🍖'], ['Pancetta', '🥓'], ['Pancetta a cubetti', '🥓'], ['Guanciale', '🥓'],
    ['Wurstel', '🌭'], ['Fesa di tacchino', '🍗'], ['Porchetta', '🍖'], ['Nduja', '🌶️'],
    // formaggi
    ['Parmigiano', '🧀'], ['Grana Padano', '🧀'], ['Grana grattugiato', '🧀'], ['Pecorino', '🧀'], ['Mozzarella', '🧀'],
    ['Mozzarella di bufala', '🧀'], ['Mozzarella per pizza', '🧀'], ['Burrata', '🧀'], ['Stracciatella', '🧀'],
    ['Scamorza', '🧀'], ['Provola', '🧀'], ['Provolone', '🧀'], ['Fontina', '🧀'], ['Asiago', '🧀'], ['Emmental', '🧀'],
    ['Gorgonzola', '🧀'], ['Taleggio', '🧀'], ['Stracchino', '🧀'], ['Crescenza', '🧀'], ['Robiola', '🧀'],
    ['Ricotta', '🧀'], ['Mascarpone', '🧀'], ['Formaggio spalmabile', '🧀'], ['Sottilette', '🧀'], ['Feta', '🧀'],
    ['Brie', '🧀'] ] },

  { name: 'Carne', icon: '🥩', products: [
    // pollo e tacchino
    ['Pollo intero', '🐔'], ['Petto di pollo', '🍗'], ['Fettine di pollo', '🍗'], ['Cosce di pollo', '🍗'],
    ['Sovracosce di pollo', '🍗'], ['Fusi di pollo', '🍗'], ['Ali di pollo', '🍗'], ['Bocconcini di pollo', '🍗'],
    ['Cotolette di pollo', '🍗'], ['Macinato di pollo', '🍗'], ['Petto di tacchino', '🦃'],
    // manzo e vitello
    ['Bistecche', '🥩'], ['Fettine di manzo', '🥩'], ['Fettine di vitello', '🥩'], ['Scaloppine', '🥩'], ['Carne macinata', '🥩'],
    ['Macinato misto', '🥩'], ['Hamburger', '🍔'], ['Spezzatino', '🥩'], ['Arrosto', '🥩'], ['Roast beef', '🥩'],
    ['Carpaccio', '🥩'], ['Tagliata', '🥩'], ['Fiorentina', '🥩'], ['Ossobuco', '🍖'], ['Carne per brodo', '🍖'],
    ['Polpette', '🧆'],
    // maiale, agnello e altro
    ['Salsiccia', '🌭'], ['Braciole di maiale', '🍖'], ['Lonza', '🍖'], ['Filetto di maiale', '🍖'], ['Costine di maiale', '🍖'],
    ['Arista', '🍖'], ['Agnello', '🍖'], ['Coniglio', '🐇'], ['Spiedini', '🍢'], ['Fegato', '🥩'] ] },

  { name: 'Pesce', icon: '🐟', products: [
    ['Salmone', '🐟'], ['Salmone affumicato', '🐟'], ['Tonno fresco', '🐟'], ['Pesce spada', '🐟'], ['Merluzzo', '🐟'],
    ['Filetti di merluzzo', '🐟'], ['Baccalà', '🐟'], ['Orata', '🐟'], ['Branzino', '🐟'], ['Sogliola', '🐟'],
    ['Platessa', '🐟'], ['Trota', '🐟'], ['Alici', '🐟'], ['Sardine', '🐟'], ['Sgombro', '🐟'], ['Gamberi', '🦐'],
    ['Gamberetti', '🦐'], ['Mazzancolle', '🦐'], ['Scampi', '🦐'], ['Calamari', '🦑'], ['Seppie', '🦑'], ['Polpo', '🐙'],
    ['Cozze', '🦪'], ['Vongole', '🦪'], ['Surimi', '🦀'] ] },

  { name: 'Gastronomia e piatti pronti', icon: '🍱', products: [
    ['Lasagne pronte', '🍝'], ['Insalata di riso', '🍚'], ['Insalata russa', '🥗'], ['Hummus', '🫘'], ['Olive', '🫒'],
    ['Pizza fresca', '🍕'], ['Pasta per pizza', '🍕'], ['Pasta sfoglia', '🥐'], ['Pasta brisée', '🥧'], ['Sushi', '🍣'],
    ['Zuppa pronta', '🍲'], ['Pollo arrosto', '🍗'], ['Tramezzini', '🥪'] ] },

  { name: 'Latte, uova e frigo', icon: '🥛', products: [
    ['Latte', '🥛'], ['Latte intero', '🥛'], ['Latte parzialmente scremato', '🥛'], ['Latte scremato', '🥛'],
    ['Latte senza lattosio', '🥛'], ['Latte a lunga conservazione', '🥛'], ['Bevanda di soia', '🥛'],
    ['Bevanda di avena', '🥛'], ['Bevanda di mandorla', '🥛'], ['Uova', '🥚'], ['Uova grandi', '🥚'], ['Burro', '🧈'],
    ['Margarina', '🧈'], ['Yogurt', '🥣'], ['Yogurt bianco', '🥣'], ['Yogurt alla frutta', '🥣'], ['Yogurt greco', '🥣'],
    ['Kefir', '🥛'], ['Panna', '🥛'], ['Panna da cucina', '🥛'], ['Panna montata', '🍦'], ['Budino', '🍮'],
    ['Pasta fresca', '🍝'], ['Tortellini', '🥟'], ['Ravioli', '🥟'], ['Gnocchi', '🥔'], ['Tofu', '🧊'],
    ['Affettati vegetali', '🌱'], ['Burger vegetali', '🌱'], ['Lievito di birra', '🍞'] ] },

  { name: 'Pasta, riso e farine', icon: '🍝', products: [
    ['Pasta', '🍝'], ['Spaghetti', '🍝'], ['Linguine', '🍝'], ['Bucatini', '🍝'], ['Penne', '🍝'], ['Rigatoni', '🍝'],
    ['Fusilli', '🍝'], ['Farfalle', '🍝'], ['Mezze maniche', '🍝'], ['Paccheri', '🍝'], ['Orecchiette', '🍝'],
    ['Pasta corta', '🍝'], ['Pasta integrale', '🍝'], ['Pasta senza glutine', '🍝'], ['Pastina', '🍝'],
    ['Lasagne', '🍝'], ['Tagliatelle', '🍝'], ['Pasta all\'uovo', '🍝'],
    ['Riso', '🍚'], ['Riso Carnaroli', '🍚'], ['Riso Arborio', '🍚'], ['Riso basmati', '🍚'], ['Riso integrale', '🍚'],
    ['Cous cous', '🍚'], ['Farro', '🌾'], ['Orzo', '🌾'], ['Quinoa', '🌾'], ['Polenta', '🌽'], ['Lenticchie secche', '🫘'],
    ['Ceci secchi', '🫘'], ['Fagioli secchi', '🫘'], ['Farina', '🌾'], ['Farina 00', '🌾'], ['Farina integrale', '🌾'],
    ['Farina di mais', '🌽'], ['Fecola di patate', '🥔'], ['Lievito per dolci', '🧁'], ['Zucchero', '🍬'],
    ['Zucchero di canna', '🍬'], ['Zucchero a velo', '🍬'], ['Sale', '🧂'], ['Sale grosso', '🧂'], ['Sale fino', '🧂'] ] },

  { name: 'Conserve, sughi e condimenti', icon: '🥫', products: [
    ['Passata di pomodoro', '🥫'], ['Polpa di pomodoro', '🥫'], ['Pelati', '🥫'], ['Concentrato di pomodoro', '🥫'],
    ['Sugo pronto', '🥫'], ['Ragù pronto', '🥫'], ['Pesto', '🌿'], ['Pesto rosso', '🌿'], ['Tonno in scatola', '🥫'],
    ['Sgombro in scatola', '🥫'], ['Acciughe sott\'olio', '🐟'], ['Legumi in scatola', '🫘'], ['Ceci in scatola', '🫘'],
    ['Fagioli in scatola', '🫘'], ['Lenticchie in scatola', '🫘'], ['Piselli in scatola', '🫛'], ['Mais in scatola', '🌽'],
    ['Capperi', '🫒'], ['Olive in barattolo', '🫒'], ['Funghi sott\'olio', '🍄'], ['Carciofini sott\'olio', '🌿'],
    ['Sottaceti', '🥒'], ['Olio extravergine', '🫒'], ['Olio di semi', '🌻'], ['Aceto', '🍶'], ['Aceto balsamico', '🍶'],
    ['Maionese', '🥚'], ['Ketchup', '🍅'], ['Senape', '🌭'], ['Salsa di soia', '🍶'], ['Dado', '🧊'], ['Brodo pronto', '🍲'],
    ['Spezie', '🌶️'], ['Pepe', '🧂'], ['Origano', '🌿'], ['Paprika', '🌶️'], ['Curry', '🍛'], ['Noce moscata', '🌰'],
    ['Cannella', '🌿'] ] },

  { name: 'Colazione e dolci', icon: '🍪', products: [
    ['Caffè', '☕'], ['Caffè macinato', '☕'], ['Caffè in grani', '☕'], ['Capsule caffè', '☕'], ['Cialde caffè', '☕'],
    ['Caffè solubile', '☕'], ['Orzo solubile', '☕'], ['Tè', '🍵'], ['Tisane', '🍵'], ['Camomilla', '🌼'],
    ['Cacao', '🍫'], ['Biscotti', '🍪'], ['Biscotti integrali', '🍪'], ['Frollini', '🍪'], ['Wafer', '🍫'],
    ['Merendine', '🧁'], ['Cereali', '🥣'], ['Muesli', '🥣'], ['Fiocchi d\'avena', '🥣'], ['Cornflakes', '🥣'],
    ['Fette biscottate', '🍞'], ['Marmellata', '🍯'], ['Confettura', '🍯'], ['Miele', '🍯'], ['Crema spalmabile', '🍫'],
    ['Burro d\'arachidi', '🥜'], ['Cioccolato', '🍫'], ['Cioccolato fondente', '🍫'], ['Cioccolato al latte', '🍫'],
    ['Torta', '🍰'], ['Crostatine', '🥧'], ['Plumcake', '🍰'], ['Savoiardi', '🍪'], ['Gocce di cioccolato', '🍫'] ] },

  { name: 'Snack e aperitivo', icon: '🥨', products: [
    ['Patatine', '🥔'], ['Popcorn', '🍿'], ['Salatini', '🥨'], ['Arachidi', '🥜'], ['Pistacchi', '🥜'], ['Tarallini', '🥨'],
    ['Nachos', '🌮'], ['Barrette', '🍫'], ['Caramelle', '🍬'], ['Chewing gum', '🍬'], ['Snack al cioccolato', '🍫'] ] },

  { name: 'Surgelati', icon: '🧊', products: [
    ['Verdure surgelate', '🥦'], ['Minestrone surgelato', '🍲'], ['Spinaci surgelati', '🥬'], ['Piselli surgelati', '🫛'],
    ['Fagiolini surgelati', '🫛'], ['Patatine fritte surgelate', '🍟'], ['Pizza surgelata', '🍕'], ['Bastoncini di pesce', '🐟'],
    ['Pesce surgelato', '🐟'], ['Frutti di mare surgelati', '🦐'], ['Gamberi surgelati', '🦐'], ['Cotolette surgelate', '🍗'],
    ['Primi piatti surgelati', '🍝'], ['Gelato', '🍨'], ['Ghiaccioli', '🍧'], ['Cubetti di ghiaccio', '🧊'],
    ['Frutti di bosco surgelati', '🫐'] ] },

  { name: 'Bevande', icon: '🥤', products: [
    ['Acqua', '💧'], ['Acqua naturale', '💧'], ['Acqua frizzante', '💧'], ['Succo di frutta', '🧃'], ['Spremuta', '🍊'],
    ['Bibite', '🥤'], ['Cola', '🥤'], ['Aranciata', '🥤'], ['Tè freddo', '🧋'], ['Acqua tonica', '🥤'],
    ['Bevande energetiche', '⚡'], ['Birra', '🍺'], ['Birra analcolica', '🍺'], ['Vino', '🍷'], ['Vino rosso', '🍷'],
    ['Vino bianco', '🥂'], ['Prosecco', '🥂'], ['Spumante', '🍾'], ['Aperitivo', '🍹'], ['Amaro', '🥃'], ['Liquori', '🥃'],
    ['Superalcolici', '🥃'] ] },

  { name: 'Casa e pulizia', icon: '🧽', products: [
    ['Detersivo piatti', '🧴'], ['Pastiglie lavastoviglie', '🧼'], ['Brillantante', '🧴'], ['Sale lavastoviglie', '🧂'],
    ['Detersivo lavatrice', '🧺'], ['Ammorbidente', '🧺'], ['Smacchiatore', '🧴'], ['Candeggina', '🧴'],
    ['Detersivo pavimenti', '🧹'], ['Sgrassatore', '🧴'], ['Anticalcare', '🧴'], ['Detergente bagno', '🚽'],
    ['Detergente vetri', '🪟'], ['Alcool', '🧴'], ['Carta igienica', '🧻'], ['Scottex', '🧻'], ['Tovaglioli', '🧻'],
    ['Fazzoletti', '🤧'], ['Sacchi spazzatura', '🗑️'], ['Sacchetti umido', '🗑️'], ['Spugne', '🧽'], ['Panni in microfibra', '🧽'],
    ['Guanti', '🧤'], ['Pellicola', '🎞️'], ['Carta forno', '📜'], ['Alluminio', '🥡'], ['Sacchetti freezer', '🛍️'],
    ['Piatti di carta', '🍽️'], ['Bicchieri di plastica', '🥤'], ['Pile', '🔋'], ['Lampadine', '💡'], ['Fiammiferi', '🔥'],
    ['Candele', '🕯️'], ['Insetticida', '🦟'] ] },

  { name: 'Igiene personale', icon: '🧼', products: [
    ['Sapone', '🧼'], ['Sapone liquido', '🧴'], ['Bagnoschiuma', '🛁'], ['Shampoo', '🧴'], ['Balsamo', '🧴'],
    ['Dentifricio', '🪥'], ['Spazzolino', '🪥'], ['Filo interdentale', '🪥'], ['Collutorio', '🧴'], ['Deodorante', '🧴'],
    ['Crema viso', '🧴'], ['Crema corpo', '🧴'], ['Crema solare', '☀️'], ['Struccante', '🧴'], ['Dischetti di cotone', '⚪'],
    ['Cotton fioc', '🦯'], ['Assorbenti', '🩹'], ['Salvaslip', '🩹'], ['Rasoi', '🪒'], ['Schiuma da barba', '🪒'],
    ['Cerotti', '🩹'], ['Salviette', '🧻'], ['Lacca', '💇'], ['Gel per capelli', '💇'] ] },

  { name: 'Neonati', icon: '🍼', products: [
    ['Pannolini', '👶'], ['Salviette neonato', '🧻'], ['Latte in polvere', '🍼'], ['Omogeneizzati', '🥣'],
    ['Pappe', '🥣'], ['Biscotti per bambini', '🍪'] ] },

  { name: 'Animali', icon: '🐾', products: [
    ['Cibo per gatti', '🐱'], ['Crocchette per gatti', '🐱'], ['Umido per gatti', '🐱'], ['Snack per gatti', '🐱'],
    ['Cibo per cani', '🐶'], ['Crocchette per cani', '🐶'], ['Umido per cani', '🐶'], ['Snack per cani', '🦴'],
    ['Lettiera', '🐾'], ['Traversine', '🐾'], ['Sacchetti per cani', '🐾'] ] },

  { name: 'Altro', icon: '🛒', products: [] },
];
