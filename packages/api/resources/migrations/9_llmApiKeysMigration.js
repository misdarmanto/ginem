/* eslint-disable @typescript-eslint/space-before-function-paren */
/* eslint-disable @typescript-eslint/no-var-requires */
'use strict'

const { BaseModelFields } = require('../baseModel')

/** @type {import('sequelize-cli').Migration} */
module.exports = {
  async up(queryInterface, DataTypes) {
    await queryInterface.createTable('llm_api_keys', {
      ...BaseModelFields,
      provider: {
        type: DataTypes.STRING(50),
        primaryKey: true,
        allowNull: false
      },
      encrypted_key: {
        type: DataTypes.TEXT,
        allowNull: false
      },
      key_hint: {
        type: DataTypes.STRING(8),
        allowNull: false
      }
    })
  },

  async down(queryInterface) {
    await queryInterface.dropTable('llm_api_keys')
  }
}
