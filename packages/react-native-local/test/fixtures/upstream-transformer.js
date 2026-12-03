// Stands in for Expo's Babel transformer: hands back what it was given.
module.exports = {
  transform: (args) => ({ given: args }),
  getCacheKey: () => "upstream",
};
