const { formatCard } = require('../../helpers/formatters');

const quizzes = [
  {
    q: "What is the capital of Australia?",
    options: ["A) Sydney", "B) Melbourne", "C) Canberra", "D) Brisbane"],
    ans: "C) Canberra"
  },
  {
    q: "Which planet is known as the Red Planet?",
    options: ["A) Venus", "B) Mars", "C) Jupiter", "D) Saturn"],
    ans: "B) Mars"
  },
  {
    q: "How many elements are in the periodic table?",
    options: ["A) 108", "B) 112", "C) 118", "D) 120"],
    ans: "C) 118"
  },
  {
    q: "What is the largest ocean on Earth?",
    options: ["A) Atlantic", "B) Indian", "C) Pacific", "D) Arctic"],
    ans: "C) Pacific"
  }
];

module.exports = {
  name: 'quiz',
  description: 'Test your general knowledge with a quiz question',
  category: 'fun',
  aliases: ['triviaquestion', 'sawal'],
  usage: '.quiz',
  permission: 'all',
  cooldown: 2,

  async execute({ reply }) {
    const item = quizzes[Math.floor(Math.random() * quizzes.length)];

    const lines = [
      `❓ *Question:*`,
      `*${item.q}*`,
      '',
      ...item.options,
      '',
      `||*Correct Answer:* ${item.ans}||`
    ];

    await reply(formatCard('TRIVIA QUIZ', lines));
  }
};
