import type { Kind } from "./engine";

/**
 * "Inspire me" suggestions, shown only on the picker's own screen.
 * Well-known names so the other player has a fair chance.
 */
export const IDEAS: Record<Kind, string[]> = {
  celebrity: [
    "Beyoncé", "Rihanna", "Taylor Swift", "Drake", "Leonardo DiCaprio", "Zendaya", "Will Smith",
    "Oprah Winfrey", "Cristiano Ronaldo", "Lionel Messi", "Serena Williams", "LeBron James",
    "Kim Kardashian", "Dwayne Johnson", "Ed Sheeran", "Adele", "Burna Boy", "Wizkid", "Tems",
    "Davido", "Lady Gaga", "Brad Pitt", "Jennifer Lopez", "Shakira", "Bad Bunny", "Usain Bolt",
    "Tom Cruise", "Keanu Reeves", "Margot Robbie", "Denzel Washington", "Harry Styles",
    "Ariana Grande", "Snoop Dogg", "Kevin Hart", "Idris Elba", "Lewis Hamilton", "Billie Eilish",
    "Justin Bieber", "Nicki Minaj", "Morgan Freeman", "Chris Hemsworth", "Viola Davis",
  ],
  character: [
    "Harry Potter", "Hermione Granger", "Spider-Man", "Batman", "Wonder Woman", "Shrek",
    "Elsa", "Simba", "Mickey Mouse", "SpongeBob SquarePants", "Homer Simpson", "Darth Vader",
    "Yoda", "Sherlock Holmes", "James Bond", "Gandalf", "Frodo Baggins", "Jack Sparrow",
    "Black Panther", "Iron Man", "Wednesday Addams", "Barbie", "Mario", "Pikachu", "Cinderella",
    "Joker", "Dracula", "Tony Soprano", "Walter White", "Daenerys Targaryen", "Jon Snow",
    "Forrest Gump", "Willy Wonka", "Winnie the Pooh", "Buzz Lightyear", "Moana", "Superman",
    "Lara Croft", "Rocky Balboa", "Mufasa", "Olaf", "Scooby-Doo",
  ],
  figure: [
    "Nelson Mandela", "Albert Einstein", "Barack Obama", "Michelle Obama", "Queen Elizabeth II",
    "Martin Luther King Jr.", "Cleopatra", "Napoleon", "Leonardo da Vinci", "William Shakespeare",
    "Mahatma Gandhi", "Steve Jobs", "Elon Musk", "Bill Gates", "Mother Teresa", "Frida Kahlo",
    "Marie Curie", "Isaac Newton", "Abraham Lincoln", "Muhammad Ali", "Michael Jackson",
    "Bob Marley", "Fela Kuti", "Chinua Achebe", "Princess Diana", "Walt Disney", "Pablo Picasso",
    "Charles Darwin", "Amelia Earhart", "Rosa Parks", "Mark Zuckerberg", "Julius Caesar",
    "Malala Yousafzai", "Wangari Maathai", "Kofi Annan", "Pelé", "Bruce Lee", "Coco Chanel",
  ],
};

/** Tap-to-fill question starters for the asker. */
export const QUICK_QUESTIONS = [
  "Are they real?",
  "Are they alive?",
  "Is it a man?",
  "Is it a woman?",
  "Are they an actor?",
  "Are they a musician?",
  "Are they an athlete?",
  "Are they from Africa?",
  "Are they American?",
  "Are they from a movie?",
  "Are they from a TV show?",
  "Are they animated?",
  "Do they have superpowers?",
  "Are they a villain?",
  "Are they over 40?",
  "Famous before 2000?",
  "Do they have kids?",
  "Have they won an award?",
];
